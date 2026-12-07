import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ai-token-counter',
  category: 'code',
  title: 'LLM Token & Cost Counter',
  description:
    'Estimate LLM token counts, inspect color-coded BPE token boundaries, check context-window headroom, and calculate API input and output costs offline.',
  intro:
    'Paste a prompt, system instruction, document excerpt, or source file to estimate how many tokens a large language model will spend on it before you send a request. Every token is highlighted in an interactive token map so you can see where words, numbers, punctuation, whitespace, CJK text, and emoji split.\n\nSwitch between four standard encoding families—Modern BPE (~200K vocab), Classic BPE (~100K vocab), SentencePiece (~32K–64K vocab), and Code BPE—to compare counts side by side, track input plus expected output against common context windows (8K to 1M or custom), and model single-request or batch API spend with editable per-million-token rates.\n\nEverything runs locally in your browser with zero external requests and zero URL persistence, so private prompts, customer data, and proprietary source code never leave your device.',
  keywords: [
    'token counter',
    'llm token counter',
    'ai token counter',
    'prompt token counter',
    'bpe tokenizer',
    'token visualizer',
    'context window calculator',
    'llm cost calculator',
    'api token cost',
    'prompt length estimator',
    'sentencepiece token counter',
    'token estimator',
  ],
  related: [
    'text/word-counter',
    'text/text-analyzer',
    'code/json-formatter',
    'code/fetch-code-generator',
    'code/diff-checker',
    'code/unicode-code-points',
  ],
  howItWorks: [
    'The estimator splits your text using Unicode-aware BPE pre-tokenization rules: contractions, leading-space word merges, 1-to-3 digit numeric runs, punctuation clusters, whitespace indentation, CJK characters, and astral emoji code points.',
    'Each encoding profile applies subword splitting heuristics tuned to its vocabulary size—from compact ~200K modern vocabularies and syntax-aware code tokenizers to ~100K classic BPE and ~32K–64K SentencePiece vocabularies.',
    'Context-window headroom adds your estimated prompt tokens and expected output tokens against your chosen limit, flagging warning (>= 80%) and overflow (> 100%) states immediately.',
    'API cost calculations multiply input and output tokens by your editable $/1M token rates and request count. All computation stays in memory in this tab; nothing is uploaded or stored in the URL.',
  ],
  faq: [
    {
      q: 'How close are these estimates to an exact model tokenizer?',
      a: 'For typical English prose, JSON, and source code, the Unicode BPE heuristics stay within roughly 3–8% of exact vocabulary merge tables while loading instantaneously with zero megabyte vocabulary downloads. For billing reconciliation or strict single-token truncation boundaries, check your provider’s exact tokenizer API.',
    },
    {
      q: 'Why do numbers, JSON keys, and non-Latin text cost more tokens?',
      a: 'Subword tokenizers allocate most of their vocabulary to frequent English words and common code fragments. Multi-digit numbers are split into 1-to-3 digit chunks, repeated punctuation or deep indentation adds structural tokens, and CJK characters or multi-byte emoji often take one to three tokens per character depending on vocabulary size.',
    },
    {
      q: 'Why are the API pricing tiers editable instead of tied to named models?',
      a: 'API prices change frequently and vary across providers, cached inputs, and batch tiers. Generic presets (Economy, Standard, Flagship, Reasoning) give a fast starting point, and you can type any exact input and output $/1M token rate to match your current plan.',
    },
    {
      q: 'Is my prompt sent anywhere or saved in the URL?',
      a: 'No. Tokenization, visualization, and cost math run entirely offline in your browser, and the form disables URL persistence so sensitive prompts and pricing inputs stay out of browser history.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown', 'application/json'],
    maxFiles: 1,
    action: 'Count tokens',
    intent: 'inspect',
    relevance: 40,
  },
});
