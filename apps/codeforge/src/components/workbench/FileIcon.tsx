import { Braces, FileCode2, FileText, FileType2, Hash, Palette } from "lucide-react";
import { langOf } from "@/lib/project/paths";

export function FileIcon({ path, className = "h-3.5 w-3.5 shrink-0" }: { path: string; className?: string }) {
  switch (langOf(path)) {
    case "html":
      return <FileCode2 className={`${className} text-orange-400`} />;
    case "css":
      return <Palette className={`${className} text-sky-400`} />;
    case "javascript":
      return <FileType2 className={`${className} text-yellow-300`} />;
    case "jsx":
    case "tsx":
      return <FileType2 className={`${className} text-cyan-300`} />;
    case "typescript":
      return <FileType2 className={`${className} text-blue-400`} />;
    case "python":
      return <Hash className={`${className} text-amber-300`} />;
    case "json":
      return <Braces className={`${className} text-lime-300`} />;
    default:
      return <FileText className={`${className} text-zinc-400`} />;
  }
}
