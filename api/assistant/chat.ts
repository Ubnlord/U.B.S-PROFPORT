import { generateAssistantReply, type AssistantChatTurn } from '../../src/utils/geminiAssistant.ts';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const body = req.body ?? {};
    const result = await generateAssistantReply({
      message: typeof body.message === 'string' ? body.message : '',
      history: Array.isArray(body.history) ? body.history as AssistantChatTurn[] : [],
      language: typeof body.language === 'string' ? body.language : undefined
    });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.status(200).json({ reply: result.reply });
  } catch (error) {
    console.error('Vercel assistant endpoint failed:', error);
    return res.status(500).json({ error: 'Unable to process AI assistant request.' });
  }
}
