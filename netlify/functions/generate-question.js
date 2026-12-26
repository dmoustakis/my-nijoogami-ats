// Netlify Serverless Function: Generates infinite Greek exam-style questions for Πρότυπα Γυμνάσια
const SKILL_PROMPTS = {
  mixed: 'οποιαδήποτε δεξιότητα Μαθηματικών ή Νεοελληνικής Γλώσσας (κλάσματα, ποσοστά, γεωμετρία, λογικά προβλήματα, λεξιλόγιο, γραμματική, σύνταξη)',
  math: 'Μαθηματικά (κλάσματα, δεκαδικοί, ποσοστά, αναλογίες, γεωμετρία, ΕΚΠ/ΜΚΔ, μέσος όρος, πιθανότητες ή λογικό πρόβλημα)',
  lang: 'Νεοελληνική Γλώσσα (συνώνυμα/αντώνυμα, οικογένειες λέξεων, επίθετο vs επίρρημα, προστακτική αορίστου, δευτερεύουσες προτάσεις, μεταβατικό/αμετάβατο/συνδετικό, σχήματα λόγου)',
  reading: 'Νεοελληνική Γλώσσα — σύντομη κατανόηση κειμένου ή σχήματα λόγου / συνδετικές λέξεις (βάλε 2-3 προτάσεις μέσα στο q)',
  vocab: 'Νεοελληνική Γλώσσα — λεξιλόγιο (συνώνυμα, αντώνυμα, οικογένειες λέξεων, ανώμαλα παραθετικά ή σημασία λέξης στο συγκείμενο)',
  grammar: 'Νεοελληνική Γλώσσα — γραμματική & συντακτικό (μέρη του λόγου, χρόνοι/εγκλίσεις, φωνή, πτώσεις, δευτερεύουσες προτάσεις)',
  fractions: 'Μαθηματικά — κλάσματα και δεκαδικοί αριθμοί',
  percents: 'Μαθηματικά — ποσοστά, εκπτώσεις και αναλογίες',
  geometry: 'Μαθηματικά — γεωμετρία (περίμετροι, εμβαδά, γωνίες, κύβος/όγκος)',
  problems: 'Μαθηματικά — σύνθετο πρόβλημα λογικής σκέψης (ΕΚΠ/ΜΚΔ, μέσος όρος, πιθανότητες, ταχύτητα ή μέθοδος κουτιών)',
};

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({
        error: 'Το GEMINI_API_KEY δεν έχει οριστεί στο Netlify Environment Variables.',
      }),
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Μη έγκυρο αίτημα.' }) };
  }

  const topicKey = SKILL_PROMPTS[body.topic] ? body.topic : 'mixed';
  const group = body.group === 'B' ? 'B' : 'A';
  const numOpts = group === 'B' ? 5 : 4;
  const seed = Math.floor(Math.random() * 100000);

  const prompt = `Φτιάξε ΜΙΑ (1) ολοκαίνουργια, πρωτότυπη και 100% σωστή μαθηματικά/γραμματικά ερώτηση πολλαπλής επιλογής για τις εξετάσεις εισαγωγής στα Πρότυπα Γυμνάσια Ελλάδας (μαθητής Ε'/ΣΤ' Δημοτικού, 11 ετών).
Θέμα: ${SKILL_PROMPTS[topicKey]}.
Επίπεδο: Ομάδα ${group}' (${numOpts} επιλογές απάντησης).
Τυχαίος σπόρος ποικιλίας: #${seed} (χρησιμοποίησε φρέσκα νούμερα/παραδείγματα, π.χ. αγώνες ταχύτητας, ποδόσφαιρο, ρομπότ, καθημερινή ζωή!).

ΕΠΕΣΤΡΕΨΕ ΜΟΝΟ ΕΓΚΥΡΟ JSON με τα εξής πεδία:
{
  "subject": "math" ή "lang",
  "skill": ένα από ["reading","vocab","grammar","fractions","percents","geometry","problems"],
  "group": "${group}",
  "q": "η εκφώνηση της ερώτησης στα ελληνικά",
  "options": [${numOpts} σύντομες, ξεκάθαρες επιλογές — ΑΚΡΙΒΩΣ ΜΙΑ σωστή!],
  "ans": ακέραιος δείκτης 0..${numOpts - 1} της σωστής απάντησης,
  "hint": "ένα έξυπνο, σύντομο στοιχείο χωρίς να αποκαλύπτει την απάντηση",
  "explain": "καθαρή εξήγηση βήμα-βήμα στα ελληνικά"
}`;

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 700,
          responseMimeType: 'application/json',
        },
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      const msg = (data && data.error && data.error.message) || 'Σφάλμα από το Gemini API.';
      return { statusCode: resp.status, headers, body: JSON.stringify({ error: msg }) };
    }

    let raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '';
    raw = raw.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed.q !== 'string' ||
      !Array.isArray(parsed.options) ||
      parsed.options.length < 4 ||
      typeof parsed.ans !== 'number' ||
      parsed.ans < 0 ||
      parsed.ans >= parsed.options.length
    ) {
      throw new Error('Μη έγκυρη μορφή ερώτησης από το AI.');
    }

    const question = {
      id: `ai_${Date.now()}_${seed}`,
      subject: parsed.subject === 'lang' ? 'lang' : 'math',
      skill: SKILL_PROMPTS[parsed.skill] ? parsed.skill : (parsed.subject === 'lang' ? 'vocab' : 'problems'),
      group: parsed.group === 'B' ? 'B' : 'A',
      q: parsed.q.trim(),
      options: parsed.options.map((o) => String(o).trim()),
      ans: parsed.ans,
      hint: String(parsed.hint || 'Διάβασε προσεκτικά τι ζητάει η ερώτηση!').trim(),
      explain: String(parsed.explain || '').trim(),
      isAI: true,
    };

    return { statusCode: 200, headers, body: JSON.stringify({ question }) };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Δεν μπόρεσα να φτιάξω ερώτηση αυτή τη στιγμή — ξαναπάτα!' }),
    };
  }
};
