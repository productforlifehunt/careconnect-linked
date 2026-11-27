/** Supervisor report micro site (`/?__site=progress`): progress, to-do, questions and remaining works per study. */
import ParticipantOverview from "./ParticipantOverview";
import shot1 from "@/assets/progress/presenter-16.03.54.png.asset.json";
import shot2 from "@/assets/progress/presenter-16.04.36.png.asset.json";
import shot3 from "@/assets/progress/presenter-16.07.18.png.asset.json";
import shot4 from "@/assets/progress/presenter-16.08.44.png.asset.json";

const SHOTS = [shot1, shot2, shot3, shot4];

import { Fragment, type ReactNode } from "react";

type Section = { title: string; progressLabel?: string; progress: ReactNode[]; todo: ReactNode[]; planned: ReactNode[]; questions: ReactNode[]; remaining: ReactNode[] };

const SECTIONS: Section[] = [
  {
    title: "1. Review paper",
    progress: [
      "Protocol paper approved in principle in early September.",
    ],
    todo: [
      "Waiting for Prof. Cao's cooperation to act as co-reviewer. He agreed with the protocol in principle, but we haven't discussed in detail when and how to start.",
      "Some word polishing may improve the writing quality, as the protocol was written at a time I couldn't see properly. Polishing can be done with me taking some painkillers and reading some inspirational stories on how some great writers managed to write with only one hand (joking 😊). But polishing or not is not entirely necessary: the protocol will only be seen in the registry, and I didn't use any AI to write it, so a lack of polish will only be seen as \"lack of polishing\".",
    ],
    planned: [
      "Before Monday: see how well I can polish, and consider it done if I see no factual errors.",
      "Before Wednesday: discuss the plan with Prof. Cao in detail, if he is working as usual next week.",
    ],
    questions: [],
    remaining: [],
  },
  {
    title: "2. Survey",
    progress: [
      "Longitudinal data collection and interviews done.",
      "Results are presented in an auto-transcribed and auto-translated web presenter, to facilitate sharing and in case a committee or publisher wants to check the original data. This web presenter enables a third-party AI to present English transcriptions directly from the original recorded Chinese interview audio, so that an English speaker can contrast and check the correctness and authenticity of the transcription and translation.",
      "Three care networks were recruited from personal connections; others were recruited online or through recruitment agencies.",
      "A formal diagnosis proof was not required. Considering it is extremely unlikely that a person would make up a story of a close relative (for example, a parent or a spouse) having a terminal disease in a 30–60 minute oral interview, only a self-assessed screening questionnaire is required.",
      <>Consent was signed online (<a className="text-primary underline" href="https://preview--careconnect-linked.lovable.app/?__site=consent" target="_blank" rel="noreferrer">consent form</a>), and participants were verbally briefed before the interview, following the latest guidelines for remote health research in China.</>,
    ],
    todo: [
      "Present the web presenter and the ATLAS.ti import to Prof. Cao. Ask whether he is also willing to use ATLAS.ti as a co-coder, and then discuss how to make the workflow work.",
    ],
    planned: [
      "Before Wednesday: discuss with Prof. Cao, and deliver an analysis protocol after the discussion.",
    ],
    questions: [],
    remaining: [
      "It is possible to invite another three care networks. One participant said she could also try to invite her uncle's care network in a rural area. Two care networks living in ‘mega communities’ could also be added. I have not contacted them further because I was busy with treatment for my hand and experiencing associated depression; they can still be added.",
    ],
  },
  {
    title: "3. Co-creation recruitment and preparation",
    progressLabel: "Progress and plan",
    progress: [
      "Publish the location-tracking-only version on the App Store in China (because notification features and GPS related features, and location, sleep related features can hardly be properly presented in a web-based prototype) as the vehicle for presenting the co-creation and think-aloud prototypes. This is the most optimal format considering app regulations and participant access in China, and it can also serve as a vehicle for recruitment through social media.",
      "Participants are not required to be daily caregivers, nor do they have to invite the whole care network. They only need to have experience of caring for a person with dementia (PWD). As shown in the interviews, some participants mentioned that they also helped with a relative, an uncle for instance, when they were together in their hometown during the New Year holiday, and acted as a caregiver. Such helpers can also be invited to join the co-creation and think-aloud.",
    ],
    todo: [],
    planned: ["Submit to the App Store in China by next week."],
    questions: [],
    remaining: [],
  },
];

const PARTS: { key: "progress" | "todo" | "planned" | "questions" | "remaining"; label: string }[] = [
  { key: "progress", label: "Progress" },
  { key: "todo", label: "To do" },
  { key: "planned", label: "Planned delivery time" },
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
            <Fragment key={s.title}>
            <section className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-xl font-semibold">{s.title}</h2>
              <div className="mt-5 space-y-5">
                {PARTS.map((p) => (
                  <div key={p.key}>
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{p.key === "progress" ? s.progressLabel ?? p.label : p.label}</h3>
                    {s[p.key].length ? (
                      <ol className="mt-2 list-decimal space-y-2 pl-5 leading-relaxed">
                        {s[p.key].map((t, i) => <li key={i}>{t}</li>)}
                      </ol>
                    ) : (
                      <p className="mt-2 text-muted-foreground">—</p>
                    )}
                    {s.title === "2. Survey" && p.key === "progress" && (
                      <>
                        <ParticipantOverview />
                        <p className="mt-4 text-sm text-muted-foreground">Example of the web presenter.</p>
                        <div className="mt-2 grid grid-cols-2 gap-3">
                          {SHOTS.map((a, i) => (
                            <a key={i} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={`Web presenter example ${i + 1}`} className="w-full rounded-md border border-border" /></a>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </section>
            {s.title === "1. Review paper" && (
              <p className="leading-relaxed text-muted-foreground">
                This app will be published to the App Store, but only invited participants can use the dementia-related
                features, for co-creation purposes. Public users can only use the location-tracking related functions,
                which are not the validation target of this co-creation study; these functions merely serve to offer the
                dementia-related features a vehicle to be legally presented to the Chinese participants who join the
                co-creation.
              </p>
            )}
            </Fragment>
          ))}
        </div>
      </div>
    </main>
  );
}
