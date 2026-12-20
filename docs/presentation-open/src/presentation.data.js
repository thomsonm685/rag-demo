/**
 * Presentation content.
 *
 * This file holds copy only. Nothing here knows about Three.js, the DOM or the
 * print document — the engine, the active template and the PDF exporter all read
 * the same structure. A slide is authored once, here.
 *
 * `section` groups slides in the navigator rail. `quiet: true` marks a slide the
 * speaker talks or screen-shares over: the layout thins out and the room dims.
 *
 * The copy here is identical to the first deck's. Where each beat *sits* in the
 * world, and which object carries it, is authored separately in `staging.js` —
 * so the staging can be re-cut without touching a word of the talk.
 */

export const presentation = {
  title: 'Haystack',
  subtitle: 'An agentic research system for public SEC records',
  author: 'Michael Thomson',
  date: 'December 2026',
  audience: 'X Corp',
  template: 'filings-void',

  slides: [
    /* ------------------------------------------------------------------ 1 */
    {
      id: 'who',
      section: 'Opening',
      type: 'title',
      eyebrow: 'Prepared for X Corp',
      title: 'Michael Thomson',
      subtitle: 'Who I am and what I build',
      body: 'Almost a decade as a software developer. I now specialise in agentic software, custom models and machine learning — AI systems, broadly.',
      meta: [
        { label: 'Building software', value: '~10 years' },
        { label: 'Specialism', value: 'Agentic systems' },
        { label: 'Also', value: 'Custom models, ML' },
      ],
      notes:
        'Keep this short. Name, roughly a decade of software, now AI systems end to end. Do not sell here — the work does that later.',
    },

    /* ------------------------------------------------------------------ 2 */
    {
      id: 'agenda',
      section: 'Opening',
      type: 'agenda',
      eyebrow: 'What we are talking about',
      title: 'A new agentic tool system for X Corp',
      body: 'Haystack — software to research and assess public SEC records.',
      bullets: [
        'The problem, and the solution — at a high level',
        'A light technical overview',
        'A live demo',
        'What the future looks like',
        'Questions, and technical deep dives',
      ],
      callout:
        'I like these to be a dialogue, not a lecture. Stop me whenever — questions are welcome throughout.',
      notes:
        'Say the dialogue line out loud and mean it. Thirty minutes total, so the deep technical material waits until the end.',
    },

    /* ------------------------------------------------------------------ 3 */
    {
      id: 'problem',
      section: 'The case',
      type: 'content',
      eyebrow: 'The problem',
      title: 'Reading filings is labour, and labour runs out',
      bullets: [
        'Searching filings is manual work. Someone reads, someone scrolls, someone has to remember where it was.',
        'People tire. Attention drops long before the document ends.',
        'Opportunities get missed — either you cannot analyse fast enough, or you never saw them at all.',
        'Research costs money, and the expensive part is a person’s time.',
      ],
      notes:
        'Ask them directly: how many filings does a deal team read in a week, and who reads them? Let them answer before moving on.',
    },

    /* ------------------------------------------------------------------ 4 */
    {
      id: 'solution',
      section: 'The case',
      type: 'split',
      eyebrow: 'Our solution, and why',
      title: 'Haystack: one place to read everything, and something that reads it with you',
      columns: [
        {
          title: 'What we built',
          bullets: [
            'A full frontend application.',
            'Software that ingests and embeds all your documents.',
            'A RAG-enabled agent that searches them faster than a person could.',
            'It creates and stores reports.',
          ],
        },
        {
          title: 'Why it is built this way',
          bullets: [
            'A single place to analyse documents, share them, and form an opinion.',
            'An agent rather than a script: it can think freely and use tools, while staying inside a defined scope.',
            'The embedding model is trained on financial data and optimised for it.',
          ],
        },
      ],
      notes:
        'The word that matters here is "agent". It decides how hard to look, it is not a fixed pipeline — but the scope it can act inside is defined by us.',
    },

    /* ------------------------------------------------------------------ 5 */
    {
      id: 'receipts',
      section: 'The case',
      type: 'stat',
      eyebrow: 'Filings',
      title: 'Research with receipts',
      body: 'Every claim in an answer is numbered to the passage it came from. Click the numeral and the filing opens, scrolled to the highlighted sentence. Nothing asks you to take the model’s word for it.',
      stats: [
        { value: '246', label: 'filings' },
        { value: '54', label: 'companies' },
        { value: '107,678', label: 'retrievable passages' },
        { value: '2015–2026', label: 'years covered' },
      ],
      footnote: 'Measured from the running system.',
      notes:
        'This is the slide for a sceptical room. The citation is not a footnote style, it is a link to the exact sentence.',
    },

    /* ------------------------------------------------------------------ 6 */
    {
      id: 'success',
      section: 'The case',
      type: 'content',
      eyebrow: 'What success looks like',
      title: 'Four outcomes, in your language',
      bullets: [
        'Full control over every document for analysis, in one place, alongside your reporting.',
        'Identify opportunities faster than you could before — and faster than your competitors.',
        'Identify opportunities you would not otherwise have seen, because of the sheer volume of data.',
        'Relieve analysis fatigue, and reduce labour costs.',
      ],
      notes:
        'Pause after this one. If they push on measurement, be straight: retrieval quality is not benchmarked yet, and that is item one on the roadmap.',
    },

    /* ------------------------------------------------------------------ 7 */
    {
      id: 'questions-1',
      section: 'The case',
      type: 'section',
      eyebrow: 'Pause',
      title: 'Questions?',
      body: 'Before we go near the technical half.',
      notes: 'Actually wait. Count to five in your head.',
    },

    /* ------------------------------------------------------------------ 8 */
    {
      id: 'build',
      section: 'Walkthrough',
      type: 'marker',
      quiet: true,
      eyebrow: 'Screen share',
      title: 'Build process and the tech',
      body: 'The original scope document, the stack, and a brief look at the code.',
      steps: ['Scope', 'Architecture', 'Code', 'Process'],
      footnote: 'Thirty minutes. We will not get bogged down — the deep dives are at the end.',
      notes:
        'Share the scope document. Walk the stack, show the code briefly, describe the process. Do not open a file you cannot explain in two sentences.',
    },

    /* ------------------------------------------------------------------ 9 */
    {
      id: 'demo',
      section: 'Walkthrough',
      type: 'marker',
      quiet: true,
      eyebrow: 'Live',
      title: 'Demo',
      body: 'The product, running.',
      steps: ['Login', 'Settings', 'Chat prompts', 'Reports', 'Account'],
      notes:
        'Order: login, settings, a couple of chat prompts, reports, account. Let a search run visibly rather than talking over it.',
    },

    /* ----------------------------------------------------------------- 10 */
    {
      id: 'reference',
      section: 'Walkthrough',
      type: 'marker',
      quiet: true,
      eyebrow: 'Screen share',
      title: 'API docs and flowchart',
      body: 'The generated reference, and the system drawn end to end.',
      steps: ['15-page API reference', 'Mermaid system flowchart'],
      notes: 'Both are generated from the system itself, so they do not drift from it.',
    },

    /* ----------------------------------------------------------------- 11 */
    {
      id: 'roadmap-1',
      section: 'Forward',
      type: 'roadmap',
      eyebrow: 'Where to go from here',
      title: 'Next',
      items: [
        'Benchmark test embedding models',
        'Optimise from telemetry and monitoring logs',
        'Create multiple agents and a routing system',
        'Implement live feed for data',
        'Pull in more sources; a dedicated document upload page and management',
        'A pre-pulled opportunity report and alerts every day, or on a news webhook',
      ],
      startIndex: 1,
      callout:
        'Being straight about the gap: retrieval quality is not yet benchmarked. Relevance scores on correct passages sit around 0.46–0.52. That is exactly why benchmarking is first on this list.',
      notes:
        'Lead with the gap if someone has already asked about accuracy. Do not defend the 0.46–0.52 — explain what benchmarking would settle.',
    },

    /* ----------------------------------------------------------------- 12 */
    {
      id: 'roadmap-2',
      section: 'Forward',
      type: 'roadmap',
      eyebrow: 'Where to go from here',
      title: 'Then',
      items: [
        'Add an LLM in the middle to reliably extract dynamic metadata',
        'Add stronger authentication',
        'Possible wiki-style retrieval later',
        'Create PDF export of answers, turned into a report or whatever format suits the results',
        'Move to a custom model, possibly offline for sensitive work',
        'Come full circle and index our own reports',
      ],
      startIndex: 7,
      notes:
        '"Offline for sensitive work" is likely to be the one they care about. Custom model, run on their own infrastructure, nothing leaving the building.',
    },

    /* ----------------------------------------------------------------- 13 */
    {
      id: 'open-floor',
      section: 'Forward',
      type: 'closing',
      eyebrow: 'Open floor',
      title: 'What would you like to pull apart?',
      body: 'More questions, or a technical dive into the code. The slides behind this one are reference material — I can jump to any of them.',
      notes:
        'Use the rail to jump into the reference slides. They are ordered roughly the way questions usually arrive.',
    },

    /* ------------------------------------------------------- reference A1 */
    {
      id: 'ref-processes',
      section: 'Reference',
      type: 'comparison',
      eyebrow: 'Reference · architecture',
      title: 'Three processes',
      columns: [
        {
          title: 'Agent',
          meta: 'Python · LangChain / deepagents',
          bullets: [
            'Owns every model call and all retrieval.',
            'One search tool, rag_search, which searches by meaning.',
            'A search can be scoped to a single ticker.',
          ],
        },
        {
          title: 'API',
          meta: 'Node · Express · MongoDB',
          bullets: [
            'Sessions, saved threads, the filing catalogue, reports.',
            'Holds no model SDK and no API key.',
            'The one box exposed to the internet is the one with no credentials worth stealing.',
          ],
        },
        {
          title: 'Interface',
          meta: 'React 19 · Vite · Tailwind v4',
          bullets: ['Everything the analyst touches.'],
        },
      ],
      notes:
        'The split is deliberate: credentials live behind the API, not on it. If they ask about procurement or security review, go to the next slide.',
    },

    /* ------------------------------------------------------- reference A2 */
    {
      id: 'ref-trust',
      section: 'Reference',
      type: 'content',
      eyebrow: 'Reference · trust boundary',
      title: 'The box on the internet has nothing worth stealing',
      bullets: [
        'The API holds no model SDK and no API key.',
        'It signs every call to the agent with HMAC-SHA256 over timestamp + method + path.',
        'The signature is valid for a 300-second window.',
        'A captured header therefore expires, and cannot be replayed against a different route.',
      ],
      footnote: 'HMAC-SHA256 · 300-second window · timestamp + method + path',
      notes:
        'Say it plainly: steal the public box and you get no keys. Steal a signed header and it is dead in five minutes and only valid for the path it signed.',
    },

    /* ------------------------------------------------------- reference A3 */
    {
      id: 'ref-stores',
      section: 'Reference',
      type: 'comparison',
      eyebrow: 'Reference · data',
      title: 'Three stores, one id',
      columns: [
        {
          title: 'S3 Vector Bucket',
          meta: 'Retrieval',
          bullets: ['Embeddings and passage text.'],
        },
        {
          title: 'S3',
          meta: 'documents/<id>',
          bullets: ['The original filings, in plain S3.'],
        },
        {
          title: 'MongoDB',
          meta: 'Application state',
          bullets: ['Catalogue, threads, reports and accounts.'],
        },
      ],
      callout: 'One filing keeps one id across all three stores.',
      notes:
        'The single id is why a citation can travel from a vector hit, to the stored filing, to the viewer, without a lookup table in the middle.',
    },

    /* ------------------------------------------------------- reference A4 */
    {
      id: 'ref-models',
      section: 'Reference',
      type: 'split',
      eyebrow: 'Reference · models',
      title: 'One variable picks the brain. The memory stays put.',
      columns: [
        {
          title: 'The chat model',
          bullets: [
            'A single variable, AGENT_MODEL, picks both provider and model.',
            'It currently defaults to openai:gpt-5.5.',
            'Anthropic is interchangeable by changing that one line.',
          ],
        },
        {
          title: 'The embedding model',
          bullets: [
            'A local, finance-tuned HuggingFace model: mukaj/fin-mpnet-base.',
            'Because embeddings are local and separate, switching chat providers never means re-ingesting the corpus.',
          ],
        },
      ],
      notes:
        'This is the lock-in question answered before it is asked. Changing provider is one line; the 107,678 passages do not move.',
    },

    /* ------------------------------------------------------- reference A5 */
    {
      id: 'ref-controls',
      section: 'Reference',
      type: 'chart',
      eyebrow: 'Reference · controls',
      title: 'Depth is a dial, and it moves two things',
      body: 'The depth control changes both how much is written and how hard the agent searches. The figures below are measured on the running system.',
      chart: {
        caption: 'Answer length and search count by depth setting',
        unit: 'words per answer',
        series: [
          { label: 'Brief', value: 223, note: '1 search' },
          { label: 'Standard', value: 584, note: '2 searches' },
          { label: 'Deep', value: 1308, note: '6 searches' },
        ],
        source: 'Measured live.',
      },
      callout:
        'A second control sets how many passages each search returns, from 1 to 50. It is a ceiling, and the model cannot raise it.',
      notes:
        'The ceiling point matters to a risk-minded audience: cost per question has an upper bound the model cannot argue its way past.',
    },

    /* ------------------------------------------------------- reference A6 */
    {
      id: 'ref-answering',
      section: 'Reference',
      type: 'split',
      eyebrow: 'Reference · runtime',
      title: 'Answering, and reports',
      columns: [
        {
          title: 'Live answering',
          bullets: [
            'Answers stream token by token.',
            'Searches are shown as they happen: which company, what query, how many passages, how long.',
            'Then a metrics line — total time, time to first word, retrieval versus thinking, searches, passages.',
          ],
        },
        {
          title: 'Reports',
          bullets: [
            'A separate agent reads whole filings and writes a report.',
            'Generation is queued and runs in the background, so you start one and walk away.',
            'Each report is shared by an unguessable link plus a short passcode.',
            'A report can be revoked, or given a new passcode.',
          ],
        },
      ],
      notes:
        'The visible search trace is the honesty mechanism: you can see what it looked for before you read what it concluded.',
    },

    /* ------------------------------------------------------- reference A7 */
    {
      id: 'ref-gap',
      section: 'Reference',
      type: 'split',
      eyebrow: 'Reference · scope and gaps',
      title: 'What else is built, and what is not yet proven',
      columns: [
        {
          title: 'Also built',
          bullets: [
            'A filing viewer that paginates a 10-K into readable sheets and opens at the cited sentence.',
            'Drag-and-drop ingest.',
            'A 15-page generated API reference.',
            'A mermaid flowchart of the whole system.',
            'LangSmith tracing on every run.',
          ],
        },
        {
          title: 'The gap',
          bullets: [
            'Retrieval quality is not yet benchmarked.',
            'Relevance scores on correct passages sit around 0.46–0.52.',
            'Which is exactly why benchmarking the embedding models is first on the roadmap.',
          ],
        },
      ],
      notes:
        'Do not soften the gap. Saying it first is cheaper than being caught by it in diligence.',
    },
  ],
};

export default presentation;
