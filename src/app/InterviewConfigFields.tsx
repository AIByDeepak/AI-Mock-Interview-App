"use client";

import { INTERVIEW_DIFFICULTIES, INTERVIEW_EXPERIENCE_LEVELS, MAX_INTERVIEW_ROLE_LENGTH } from "./interviewConfiguration.mjs";
import styles from "./InterviewConfigFields.module.css";

type Props = {
  role: string;
  experience: string;
  difficulty: string;
  onRoleChange: (value: string) => void;
  onExperienceChange: (value: string) => void;
  onDifficultyChange: (value: string) => void;
};

export default function InterviewConfigFields({ role, experience, difficulty, onRoleChange, onExperienceChange, onDifficultyChange }: Props) {
  return <section className={styles.panel} aria-label="Interview configuration">
    <label className={styles.role}>Target role<input aria-label="Target role" type="text" value={role} onChange={event => onRoleChange(event.target.value)} maxLength={MAX_INTERVIEW_ROLE_LENGTH} placeholder="e.g. Senior Backend Engineer" required/><small>{role.length}/{MAX_INTERVIEW_ROLE_LENGTH}</small></label>
    <label>Experience level<select aria-label="Experience level" value={experience} onChange={event => onExperienceChange(event.target.value)}>{INTERVIEW_EXPERIENCE_LEVELS.map(value => <option key={value}>{value}</option>)}</select></label>
    <label>Difficulty<select aria-label="Interview difficulty" value={difficulty} onChange={event => onDifficultyChange(event.target.value)}>{INTERVIEW_DIFFICULTIES.map(value => <option key={value}>{value}</option>)}</select></label>
  </section>;
}
