/** Supervisor report micro site (`/?__site=progress`): progress, to-do, questions and remaining works per study. */
type Section = { title: string; progress: string[]; todo: string[]; questions: string[]; remaining: string[] };

const SECTIONS: Section[] = [
  {
    title: "1. Review paper",
    progress: [
      "Protocol paper approved in principle in early September.",
    ],
    todo: [
      "Waiting for Prof. Cao's cooperation to act as co-author. He agreed with the protocol in principle, and we haven't discussed in detail when and how to start.",
      "Some word polishing may improve the writing quality, as the protocol was written at a time I couldn't see properly. Polishing can be done with me taking some painkillers and reading some inspirational stories on how great writers managed to write with only one hand (joking 😊). But polishing or not is not entirely necessary: the protocol will only be seen in the registry, and I didn't use any AI to write it, so a lack of polish will only be seen as \"lack of polishing\".",
    ],
    questions: [],
    remaining: [],
  },
  {
    title: "2. Survey",
    progress: [
      "Longitudinal data collection and interviews done.",
      "Results are presented in an auto-transcribed and auto-translated web presenter, to facilitate sharing and in case a committee or publisher wants to check the original data.",
      "Three care networks were recruited from personal connections; others were recruited online or through recruitment agencies.",
      "A formal diagnosis proof is not required. Considering how unlikely it is that a person would make up a story of a close relative having a terminal disease in a 30–60 minute interview, only a self-assessed screening questionnaire is required.",
    ],
    todo: [],
    questions: [],
    remaining: [],
  },
];

const PARTS: { key: keyof Omit<Section, "title">; label: string }[] = [
  { key: "progress", label: "Progress" },
  { key: "todo", label: "To do" },
  { key: "questions", label: "Questions" },
  { key: "remaining", label: "Remaining works" },
];

export default function ProgressApp() {
  return (
    <main className="min-h-dvh bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Progress, To-do and Questions</h1>
        <div className="mt-10 space-y-10">
          {SECTIONS.map((s) => (
            <section key={s.title} className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-xl font-semibold">{s.title}</h2>
              <div className="mt-5 space-y-5">
                {PARTS.map((p) => (
                  <div key={p.key}>
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{p.label}</h3>
                    {s[p.key].length ? (
                      <ol className="mt-2 list-decimal space-y-2 pl-5 leading-relaxed">
                        {s[p.key].map((t, i) => <li key={i}>{t}</li>)}
                      </ol>
                    ) : (
                      <p className="mt-2 text-muted-foreground">—</p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
