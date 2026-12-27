// Netlify Serverless Function: Infinite AI Question Generator
// Protected with ALLOW_AI_FEATURES gate, Firebase ID token verification, CORS restriction & strict schema validation.
const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyBn9D4rlbd8pr1jw9mTM2h47RM04C8k0dg';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'https://my-nijoogami-ats.netlify.app';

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

const VALID_SKILLS = ['reading', 'vocab', 'grammar', 'fractions', 'percents', 'geometry', 'problems'];

async function verifyFirebaseUser(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return (data && data.users && data.users[0]) || null;
  } catch {
    return null;
  }
}

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  // P0-4 safety gate
  if (process.env.ALLOW_AI_FEATURES !== 'true') {
    return {
      statusCode: 403,
      headers,
      body: JSON.stringify({
        error: 'Οι AI λειτουργίες είναι προσωρινά απενεργοποιημένες από τις ρυθμίσεις ασφαλείας (ALLOW_AI_FEATURES).',
      }),
    };
  }

  const user = await verifyFirebaseUser(event.headers.authorization || event.headers.Authorization);
  if (!user) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: 'Απαιτείται σύνδεση χρήστη (☁️) για τη δημιουργία AI ερωτήσεων.' }),
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({ error: 'Το GEMINI_API_KEY δεν έχει οριστεί στο Netlify.' }),
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Μη έγκυρο JSON.' }) };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Μη έγκυρο αίτημα.' }) };
  }

  const topicKey = SKILL_PROMPTS[body.topic] ? body.topic : 'mixed';
  const group = body.group === 'B' ? 'B' : 'A';
  const numOpts = group === 'B' ? 5 : 4;
  const seed = Math.floor(Math.random() * 100000);

  const prompt = `Φτιάξε ΜΙΑ (1) ολοκαίνουργια, πρωτότυπη και σαφή ερώτηση πολλαπλής επιλογής για τις εξετάσεις εισαγωγής στα Πρότυπα Γυμνάσια Ελλάδας (μαθητής Ε'/ΣΤ' Δημοτικού).
Θέμα: ${SKILL_PROMPTS[topicKey]}.
Επίπεδο: Ομάδα ${group}' (${numOpts} διαφορετικές επιλογές απάντησης).
Τυχαίος σπόρος ποικιλίας: #${seed}.

ΕΠΕΣΤΡΕΨΕ ΜΟΝΟ ΕΓΚΥΡΟ JSON χωρίς markdown:
{
  "subject": "math" ή "lang",
  "skill": ένα από ["reading","vocab","grammar","fractions","percents","geometry","problems"],
  "group": "${group}",
  "q": "η εκφώνηση της ερώτησης στα ελληνικά (plain text)",
  "options": [ΑΚΡΙΒΩΣ ${numOpts} σύντομες, διακριτές επιλογές, ΜΙΑ σωστή],
  "ans": ακέραιος δείκτης 0..${numOpts - 1},
  "hint": "ένα σύντομο στοιχείο χωρίς να αποκαλύπτει την απάντηση",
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
      signal: AbortSignal.timeout(15000),
    });

    const data = await resp.json();
    if (!resp.ok) {
      const msg = (data && data.error && data.error.message) || 'Σφάλμα από το Gemini API.';
      return { statusCode: resp.status, headers, body: JSON.stringify({ error: msg }) };
    }

    let raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '';
    raw = raw.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(raw);

    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
    const options = Array.isArray(parsed.options)
      ? parsed.options.map((o) => String(o || '').trim().slice(0, 220))
      : [];
    const distinct = new Set(options.map((o) => o.toLowerCase()));
    const validAns = Number.isInteger(parsed.ans) && parsed.ans >= 0 && parsed.ans < numOpts;
    const validSkill = VALID_SKILLS.includes(parsed.skill);
    const validSubject = parsed.subject === 'math' || parsed.subject === 'lang';

    if (
      typeof parsed.q !== 'string' ||
      !parsed.q.trim() ||
      options.length !== numOpts ||
      options.some((o) => !o) ||
      distinct.size !== numOpts ||
      !validAns ||
      !validSkill ||
      !validSubject
    ) {
      throw new Error('Schema validation failed');
    }

    const question = {
      id: `ai_${Date.now()}_${seed}`,
      subject: parsed.subject,
      skill: parsed.skill,
      group,
      q: parsed.q.trim().slice(0, 800),
      options,
      ans: parsed.ans,
      hint: String(parsed.hint || 'Διάβασε προσεκτικά τι ζητάει η ερώτηση!').trim().slice(0, 300),
      explain: String(parsed.explain || '').trim().slice(0, 800),
      isAI: true,
    };

    return { statusCode: 200, headers, body: JSON.stringify({ question }) };
  } catch {
    return {
      statusCode: 502,
      headers,
      body: JSON.stringify({ error: 'Δεν μπόρεσα να φτιάξω έγκυρη ερώτηση — ξαναπάτα!' }),
    };
  }
};
