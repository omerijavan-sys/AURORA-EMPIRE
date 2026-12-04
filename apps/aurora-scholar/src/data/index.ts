import physics from './banks/physics.json';
import mathematics from './banks/mathematics.json';
import chemistry from './banks/chemistry.json';
import type { Question, SubjectId } from '../types';

export const QUESTIONS: Question[] = [...physics, ...mathematics, ...chemistry] as Question[];
export const BY_ID: Record<string, Question> = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

export interface SubjectMeta {
  id: SubjectId;
  name: string;
  short: string;
  color: string;
}
export const SUBJECTS: SubjectMeta[] = [
  { id: 'physics', name: 'Physics', short: 'PHY', color: '#38bdf8' },
  { id: 'mathematics', name: 'Mathematics', short: 'MAT', color: '#a78bfa' },
  { id: 'chemistry', name: 'Chemistry', short: 'CHE', color: '#34d399' },
];
export const subjectMeta = (id: SubjectId): SubjectMeta => SUBJECTS.find((s) => s.id === id)!;

export const subtopicKey = (q: Pick<Question, 'subject' | 'topic' | 'subtopic'>): string => `${q.subject}/${q.topic}/${q.subtopic}`;

export interface SubtopicNode {
  key: string;
  subject: SubjectId;
  topic: string;
  subtopic: string;
  ids: string[];
}
export interface TopicNode {
  subject: SubjectId;
  topic: string;
  subtopics: SubtopicNode[];
}

/** subject → topic → subtopic tree in bank order. */
export const TREE: TopicNode[] = (() => {
  const topics = new Map<string, TopicNode>();
  for (const q of QUESTIONS) {
    const tk = `${q.subject}/${q.topic}`;
    let t = topics.get(tk);
    if (!t) topics.set(tk, (t = { subject: q.subject, topic: q.topic, subtopics: [] }));
    const key = subtopicKey(q);
    let s = t.subtopics.find((x) => x.key === key);
    if (!s) t.subtopics.push((s = { key, subject: q.subject, topic: q.topic, subtopic: q.subtopic, ids: [] }));
    s.ids.push(q.id);
  }
  return [...topics.values()];
})();
export const SUBTOPICS: SubtopicNode[] = TREE.flatMap((t) => t.subtopics);
