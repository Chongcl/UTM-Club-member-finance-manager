import { NextRequest, NextResponse } from 'next/server';

const DEFAULT_MODEL_CHAIN = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];
const MAX_PDF_BYTES = 15 * 1024 * 1024;
const PER_MODEL_TIMEOUT_MS = 12000;
const TOTAL_BUDGET_MS = 22000;

function parseJsonResponse(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const tryParse = (candidate: string) => {
    try {
      const parsed = JSON.parse(candidate);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const fenced = tryParse(fenceMatch[1].trim());
    if (fenced) return fenced;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(trimmed.slice(firstBrace, lastBrace + 1));
  }

  return null;
}

function normalizeDateIso(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return trimmed;
    }
  }
  return null;
}

function normalizePositiveAmount(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string'
      ? Number(raw.replace(/[^0-9.-]/g, ''))
      : NaN;
  if (!Number.isFinite(num) || num <= 0) return null;
  return Number(num.toFixed(2));
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ ok: false, error: 'missing_api_key' }, { status: 200 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_form_data' }, { status: 200 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ ok: false, error: 'missing_file' }, { status: 200 });
  }

  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf || file.size <= 0 || file.size > MAX_PDF_BYTES) {
    return NextResponse.json({ ok: false, error: 'invalid_pdf' }, { status: 200 });
  }

  const bytes = await file.arrayBuffer();
  const base64 = Buffer.from(bytes).toString('base64');

  const envModel = process.env.GEMINI_MODEL?.trim();
  const modelChain = Array.from(
    new Set([envModel, ...DEFAULT_MODEL_CHAIN].filter((m): m is string => Boolean(m)))
  );

  const prompt = [
    'Extract receipt/invoice details from this PDF document for a Malaysian university student club reimbursement claim.',
    'Return ONLY strict JSON matching:',
    '{"merchant":"string","amount":number|null,"date":"YYYY-MM-DD"|null,"suggestedCategory":"string","taxAmount":number|null,"rawText":"short summary of merchant, date, and total lines"}',
    'Rules:',
    '- amount: final grand total paid in RM (positive number, or null if unclear). Do not pick invoice number or phone number.',
    '- merchant: short clean shop/vendor/platform name (e.g., Shopee, Grab, Popular, 99 Speedmart). Empty string if unclear.',
    '- date: transaction/receipt date formatted strictly as YYYY-MM-DD, or null if unclear.',
    '- suggestedCategory: one of Equipment, Printing & Stationery, Refreshments & Food, Transport & Travel, Prizes & Gifts, Competition Fee, General Expenses (empty string if unsure).',
    '- taxAmount: SST/tax number if shown, else null.',
    '- rawText: 2-4 concise plain lines summarizing merchant, date, itemized total, and grand total.',
  ].join('\n');

  const startedAt = Date.now();
  for (const model of modelChain) {
    if (req.signal?.aborted) break;
    if (Date.now() - startedAt > TOTAL_BUDGET_MS) break;

    try {
      const signals: AbortSignal[] = [AbortSignal.timeout(PER_MODEL_TIMEOUT_MS)];
      if (req.signal) signals.push(req.signal);

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType: 'application/pdf',
                      data: base64,
                    },
                  },
                  { text: prompt },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.1,
              maxOutputTokens: 600,
              ...(model.includes('lite') ? {} : { thinkingConfig: { thinkingLevel: 'low' } }),
            },
          }),
          signal: AbortSignal.any(signals),
        }
      );

      if (!response.ok) {
        continue;
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
      };

      const candidateText =
        payload?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('')
          .trim() || '';

      const parsed = parseJsonResponse(candidateText);
      if (!parsed) continue;

      const merchant = typeof parsed.merchant === 'string' ? parsed.merchant.trim().slice(0, 120) : '';
      const amount = normalizePositiveAmount(parsed.amount);
      const date = normalizeDateIso(parsed.date);
      const suggestedCategory =
        typeof parsed.suggestedCategory === 'string' ? parsed.suggestedCategory.trim().slice(0, 60) : '';
      const taxAmount = normalizePositiveAmount(parsed.taxAmount);
      const rawText = typeof parsed.rawText === 'string' ? parsed.rawText.trim().slice(0, 1000) : '';

      return NextResponse.json({
        ok: true,
        merchant,
        amount,
        date,
        suggestedCategory,
        taxAmount,
        rawText,
        confidence: 92,
      });
    } catch {
      continue;
    }
  }

  return NextResponse.json({ ok: false, error: 'scan_failed' }, { status: 200 });
}
