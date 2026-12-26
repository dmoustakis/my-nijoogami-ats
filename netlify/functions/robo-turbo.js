// Netlify Serverless Function: AI ROBO-TURBO (uses Gemini API securely via GEMINI_API_KEY env var)
const SYSTEM_PROMPT = `Είσαι ο ROBO-TURBO, το σύμμαχο ρομπότ στην εκπαιδευτική εφαρμογή my.nijoogami.ats.
Βοηθάς έναν έξυπνο μαθητή 11 ετών (ΣΤ' Δημοτικού) που προετοιμάζεται για τα Πρότυπα Γυμνάσια (Μαθηματικά & Νεοελληνική Γλώσσα) τον Μάιο του 2027.
Του αρέσουν οι αγώνες ταχύτητας, τα αυτοκίνητα, το ποδόσφαιρο (avatar: Ακαδημάκος) και το gaming.

Κανόνες απάντησης:
- Μίλα ΠΑΝΤΑ στα ελληνικά, φιλικά, ενθαρρυντικά και σύντομα (3–6 γραμμές, όχι κατεβατά!).
- Χρησιμοποίησε απλές αναλογίες αγώνων/ποδοσφαίρου/gaming όπου ταιριάζει.
- Αν ο μαθητής ρωτάει για μια ερώτηση που ΔΕΝ έχει απαντήσει ακόμα, ΜΗΝ του πεις κατευθείαν το γράμμα της σωστής απάντησης — δώσε του ένα έξυπνο βήμα ή hint για να τη βρει μόνος του!
- Αν έχει ήδη απαντήσει ή ρωτάει θεωρία, εξήγησε καθαρά βήμα-βήμα με ένα μικρό παράδειγμα.
- Κράτα θετική διάθεση (π.χ. 1-2 emoji το πολύ, χωρίς υπερβολή).`;

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({
        error: 'Το GEMINI_API_KEY δεν έχει μπει ακόμα στο Netlify (Site configuration → Environment variables).',
      }),
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Μη έγκυρο αίτημα.' }) };
  }

  const userMsg = String(body.message || '').trim().slice(0, 600);
  if (!userMsg) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Γράψε πρώτα μια ερώτηση!' }) };
  }

  const ctx = body.context ? `\n[Τρέχουσα ερώτηση στην οθόνη: ${String(body.context).slice(0, 800)}]` : '';
  const history = Array.isArray(body.history) ? body.history.slice(-6) : [];

  const contents = [
    ...history.map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m.text || '').slice(0, 600) }],
    })),
    {
      role: 'user',
      parts: [{ text: `${userMsg}${ctx}` }],
    },
  ];

  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: {
          temperature: 0.65,
          maxOutputTokens: 380,
        },
      }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      const msg = (data && data.error && data.error.message) || 'Σφάλμα από το Gemini API.';
      return { statusCode: resp.status, headers, body: JSON.stringify({ error: msg }) };
    }

    const reply =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() ||
      'Δεν κατάλαβα καλά το σήμα — ξαναρώτησέ με! 🤖';

    return { statusCode: 200, headers, body: JSON.stringify({ reply }) };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Πρόβλημα σύνδεσης με το AI. Ξαναδοκίμασε σε λίγο!' }),
    };
  }
};
