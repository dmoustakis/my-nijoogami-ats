// Netlify Serverless Function: AI ROBO-TURBO
// Protected with ALLOW_AI_FEATURES gate, Firebase ID token verification, CORS restriction & strict validation.
const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyBn9D4rlbd8pr1jw9mTM2h47RM04C8k0dg';
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'https://my-nijoogami-ats.netlify.app';

const SYSTEM_PROMPT = `Είσαι ο ROBO-TURBO, το σύμμαχο ρομπότ στην εκπαιδευτική εφαρμογή my.nijoogami.ats.
Βοηθάς έναν έξυπνο μαθητή (ΣΤ' Δημοτικού) που προετοιμάζεται για τα Πρότυπα Γυμνάσια (Μαθηματικά & Νεοελληνική Γλώσσα).
Του αρέσουν οι αγώνες ταχύτητας, τα αυτοκίνητα, το ποδόσφαιρο (avatar: Ακαδημάκος) και το gaming.

Κανόνες απάντησης:
- Μίλα ΠΑΝΤΑ στα ελληνικά, φιλικά, ενθαρρυντικά και σύντομα (3–6 γραμμές).
- Χρησιμοποίησε απλές αναλογίες αγώνων/ποδοσφαίρου/gaming όπου ταιριάζει.
- Αν ο μαθητής ρωτάει για μια ερώτηση που ΔΕΝ έχει απαντήσει ακόμα, ΜΗΝ του πεις το γράμμα της σωστής απάντησης — δώσε hint!
- Αν έχει ήδη απαντήσει ή ρωτάει θεωρία, εξήγησε καθαρά βήμα-βήμα με ένα μικρό παράδειγμα.`;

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
  const origin = (event.headers && (event.headers.origin || event.headers.Origin)) || '';
  const allowOrigin = origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : ALLOWED_ORIGIN;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  // P0-4 safety gate: AI features stay off unless parent explicitly enables them after reviewing terms.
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
      body: JSON.stringify({ error: 'Απαιτείται σύνδεση χρήστη (☁️) για τη χρήση του AI.' }),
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

  const userMsg = typeof body.message === 'string' ? body.message.trim().slice(0, 600) : '';
  if (!userMsg) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Γράψε πρώτα μια ερώτηση!' }) };
  }

  const ctx = typeof body.context === 'string' && body.context.trim()
    ? `\n[Τρέχουσα ερώτηση: ${body.context.trim().slice(0, 800)}]`
    : '';

  const history = Array.isArray(body.history)
    ? body.history
        .filter((m) => m && typeof m === 'object' && typeof m.text === 'string' && m.text.trim())
        .slice(-6)
    : [];

  const contents = [
    ...history.map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text.trim().slice(0, 600) }],
    })),
    { role: 'user', parts: [{ text: `${userMsg}${ctx}` }] },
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
        generationConfig: { temperature: 0.65, maxOutputTokens: 380 },
      }),
      signal: AbortSignal.timeout(15000),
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
  } catch {
    return {
      statusCode: 502,
      headers,
      body: JSON.stringify({ error: 'Πρόβλημα σύνδεσης ή timeout με το AI. Ξαναδοκίμασε!' }),
    };
  }
};
