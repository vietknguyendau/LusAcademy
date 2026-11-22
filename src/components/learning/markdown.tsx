import ReactMarkdown from "react-markdown";

/**
 * Renders management-written lesson text. Raw HTML is NOT rendered
 * (react-markdown escapes it by default), so lesson content can't inject scripts.
 */
export function LessonMarkdown({ children }: { children: string }) {
  return (
    <div
      className="space-y-4 text-[17px] leading-relaxed text-ink [&_a]:font-semibold [&_a]:text-navy-700 [&_a]:underline [&_h2]:pt-2 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-navy-900 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-navy-900 [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-1.5 [&_ol]:pl-6 [&_strong]:text-navy-900 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-6"
    >
      <ReactMarkdown
        components={{
          a: ({ href, children: c }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {c}
            </a>
          ),
          img: () => null, // images are uploaded as media assets, not hot-linked
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
