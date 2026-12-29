import React, { useMemo, useState } from "react";

function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Tokenize inline code, links, bold, italic safely without innerHTML
  const pattern =
    /(`[^`]+`)|(\[([^\]]+)\]\(((?:[^()]+|\([^()]*\))+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[1]) {
      nodes.push(
        <code key={key} className="lms-md-inline-code">
          {match[1].slice(1, -1)}
        </code>
      );
    } else if (match[2]) {
      const label = match[3];
      const href = sanitizeHref(match[4]);
      if (href) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="lms-md-link"
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[5]) {
      nodes.push(<strong key={key}>{match[6]}</strong>);
    } else if (match[7]) {
      nodes.push(<em key={key}>{match[8]}</em>);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export const SafeMarkdown: React.FC<{ content: string; className?: string }> = ({
  content,
  className = "",
}) => {
  const blocks = useMemo(() => {
    const lines = (content || "").replace(/\r\n/g, "\n").split("\n");
    const out: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (line.trim().startsWith("```")) {
        const lang = line.trim().slice(3).trim();
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        i++; // skip closing fence
        out.push(
          <pre key={`code-${i}`} className="lms-md-pre" data-lang={lang || undefined}>
            <code>{codeLines.join("\n")}</code>
          </pre>
        );
        continue;
      }

      // Headings
      const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
      if (headingMatch) {
        const level = headingMatch[1].length;
        const text = headingMatch[2];
        if (level === 1) {
          out.push(<h4 key={`h-${i}`} className="lms-md-h1">{renderInline(text, `h1-${i}`)}</h4>);
        } else if (level === 2) {
          out.push(<h5 key={`h-${i}`} className="lms-md-h2">{renderInline(text, `h2-${i}`)}</h5>);
        } else {
          out.push(<h6 key={`h-${i}`} className="lms-md-h3">{renderInline(text, `h3-${i}`)}</h6>);
        }
        i++;
        continue;
      }

      // Markdown table
      if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2;
        const bodyRows: string[][] = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          bodyRows.push(splitTableRow(lines[i]));
          i++;
        }
        out.push(
          <div key={`tbl-${i}`} className="table-wrap lms-md-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {headers.map((h, idx) => (
                    <th key={idx}>{renderInline(h, `th-${i}-${idx}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {headers.map((_, cIdx) => (
                      <td key={cIdx}>{renderInline(row[cIdx] || "", `td-${i}-${rIdx}-${cIdx}`)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Unordered list
      if (/^\s*[-*+]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
          i++;
        }
        out.push(
          <ul key={`ul-${i}`} className="lms-md-list">
            {items.map((item, idx) => (
              <li key={idx}>{renderInline(item, `li-${i}-${idx}`)}</li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
          i++;
        }
        out.push(
          <ol key={`ol-${i}`} className="lms-md-list lms-md-ol">
            {items.map((item, idx) => (
              <li key={idx}>{renderInline(item, `oli-${i}-${idx}`)}</li>
            ))}
          </ol>
        );
        continue;
      }

      // Blank line
      if (line.trim() === "") {
        i++;
        continue;
      }

      // Paragraph
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !lines[i].trim().startsWith("```") &&
        !/^(#{1,3})\s+/.test(lines[i].trim()) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i])
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      out.push(
        <p key={`p-${i}`} className="lms-md-p">
          {renderInline(paraLines.join(" "), `p-${i}`)}
        </p>
      );
    }

    return out;
  }, [content]);

  if (!content.trim()) {
    return <p className="muted text-xs">No formatted instructions provided.</p>;
  }

  return <div className={`lms-markdown ${className}`}>{blocks}</div>;
};

interface MarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  label?: string;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  placeholder = "Write assignment instructions in Markdown...",
  rows = 7,
  label = "Assignment Instructions (Markdown)",
}) => {
  const [mode, setMode] = useState<"write" | "preview">("write");

  const insertSnippet = (snippet: string) => {
    onChange(value ? `${value}\n${snippet}` : snippet);
    setMode("write");
  };

  return (
    <div className="lms-md-editor">
      <div className="lms-md-editor-header">
        <span className="erp-field-label">{label}</span>
        <div className="lms-md-editor-tabs" role="tablist" aria-label="Markdown editor mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "write"}
            className={`lms-md-tab ${mode === "write" ? "active" : ""}`}
            onClick={() => setMode("write")}
          >
            Write
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "preview"}
            className={`lms-md-tab ${mode === "preview" ? "active" : ""}`}
            onClick={() => setMode("preview")}
          >
            Preview
          </button>
        </div>
      </div>

      {mode === "write" && (
        <div className="lms-md-toolbar" aria-label="Markdown formatting helpers">
          <button type="button" className="lms-md-tool-btn" onClick={() => insertSnippet("## Section Title")}>
            H2
          </button>
          <button type="button" className="lms-md-tool-btn" onClick={() => insertSnippet("**Important:** ")}>
            Bold
          </button>
          <button type="button" className="lms-md-tool-btn" onClick={() => insertSnippet("- Requirement item")}>
            List
          </button>
          <button type="button" className="lms-md-tool-btn" onClick={() => insertSnippet("```\n// code example\n```")}>
            Code
          </button>
          <button
            type="button"
            className="lms-md-tool-btn"
            onClick={() => insertSnippet("| Criterion | Marks |\n| --- | --- |\n| Analysis | 5 |")}
          >
            Table
          </button>
          <button
            type="button"
            className="lms-md-tool-btn"
            onClick={() => insertSnippet("[Reference Guide](https://example.edu)")}
          >
            Link
          </button>
        </div>
      )}

      {mode === "write" ? (
        <textarea
          className="erp-textarea lms-md-textarea"
          rows={rows}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <div className="lms-md-preview-box" data-testid="markdown-preview">
          <SafeMarkdown content={value} />
        </div>
      )}
    </div>
  );
};
