export type SubjectId = 'physics' | 'mathematics' | 'chemistry';
export type Rating = 0 | 1 | 2 | 3;

export interface Step {
  title: string;
  /** KNEC-style mark label: B = independent mark, M = method mark, A = accuracy mark. */
  mark: string;
  body: string;
}

export interface Question {
  id: string;
  subject: SubjectId;
  topic: string;
  subtopic: string;
  marks: number;
  difficulty: 1 | 2 | 3;
  /** Text with inline $LaTeX$. */
  prompt: string;
  steps: [Step, Step, Step, Step];
  /** LaTeX for the final answer. */
  answer: string;
  /** Numeric value used to check a typed answer. */
  value: number;
  unit: string;
  tolerance: number;
}
