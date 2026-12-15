const DEFAULT_MODEL = 'gemini-2.0-flash'

export function numbersAreSupported(text: string, allowed: number[]): boolean {
  const allowedValues = new Set(allowed.map((value) => Number(value.toFixed(2)).toString()))
  const found = text.match(/\d+(?:[.,]\d+)?/g) ?? []

  return found.every((token) => {
    const normalized = Number(token.replace(/,/g, ''))
    if (!Number.isFinite(normalized)) return false
    if (normalized >= 1900 && normalized <= 2100) return true // years
    return allowedValues.has(Number(normalized.toFixed(2)).toString())
  })
}

export async function geminiNarrative(input: {
  summary: string
  facts: string[]
  allowedNumbers: number[]
}): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) return null

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL
  const prompt = [
    'You are a concise personal finance coach for an Indian user.',
    'Rewrite the summary in at most two short sentences.',
    'Use only the facts and numbers provided. Do not invent transactions, merchants, or figures.',
    'Return plain text with no markdown.',
    '',
    `Summary: ${input.summary}`,
    `Facts: ${input.facts.join('; ')}`,
  ].join('\n')

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 120 },
        }),
        signal: AbortSignal.timeout(5000),
      }
    )

    if (!response.ok) return null

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
    if (!text) return null
    if (!numbersAreSupported(text, input.allowedNumbers)) return null

    return text.slice(0, 400)
  } catch {
    return null
  }
}
