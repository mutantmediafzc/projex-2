import { richBlocks, type RichRun } from "@/lib/richText";

const Run = ({ run }: { run: RichRun }) => {
  const cls = [run.bold ? "font-semibold" : "", run.italic ? "italic" : "", run.underline ? "underline" : ""].filter(Boolean).join(" ");
  return cls ? <span className={cls}>{run.text}</span> : <>{run.text}</>;
};

/** An invoice or quote line description, rich or plain, as text with its bold, italic and lists. No HTML is injected. */
export default function RichDescription({ text, className = "" }: { text: string | null | undefined; className?: string }) {
  const blocks = richBlocks(text);
  return (
    <div className={`space-y-0.5 whitespace-pre-line ${className}`}>
      {blocks.map((block, i) =>
        block.kind === "p" ? (
          <p key={i} className={block.runs.length ? "" : "h-3"}>
            {block.runs.map((run, j) => (
              <Run key={j} run={run} />
            ))}
          </p>
        ) : (
          <p key={i} className="flex gap-2 pl-1">
            <span className="shrink-0 tabular-nums">{block.kind === "bullet" ? "•" : `${block.n}.`}</span>
            <span>
              {block.runs.map((run, j) => (
                <Run key={j} run={run} />
              ))}
            </span>
          </p>
        ),
      )}
    </div>
  );
}
