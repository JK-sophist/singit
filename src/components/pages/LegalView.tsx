import { LEGAL, LEGAL_STATUS, LEGAL_VERSION, type LegalKey } from "@/content/legal";
import { PageScreen, Paper, PaperTitle } from "../ui";

export function LegalView({ doc }: { doc: LegalKey }) {
  return (
    <PageScreen title={LEGAL[doc].title} meta={`버전 ${LEGAL_VERSION}`}>
      {LEGAL_STATUS === "draft" && (
        <p className="mb-3 rounded-md border-[1.5px] border-ink bg-yellow px-3 py-2 text-[15px] font-semibold text-ink" data-testid="legal-draft">
          법률 검토 전 초안이에요. 확정된 내용이 아니고, 서비스를 공개하기 전에 바뀌어요.
        </p>
      )}
      {LEGAL[doc].sections.map((s) => (
        <Paper key={s.title}>
          <PaperTitle>{s.title}</PaperTitle>
          {s.body.map((b) => (
            <p key={b} className="mt-2 text-[16px] leading-relaxed">
              {b}
            </p>
          ))}
        </Paper>
      ))}
    </PageScreen>
  );
}
