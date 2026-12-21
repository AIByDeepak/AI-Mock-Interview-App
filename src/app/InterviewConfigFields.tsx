"use client";

import { INTERVIEW_DIFFICULTIES, INTERVIEW_EXPERIENCE_LEVELS, interviewSelectionValue, isInterviewRoleInputInvalid, MAX_INTERVIEW_ROLE_LENGTH } from "./interviewConfiguration.mjs";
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
  const roleInvalid = isInterviewRoleInputInvalid(role);
  const selectedExperience = interviewSelectionValue(experience, INTERVIEW_EXPERIENCE_LEVELS);
  const selectedDifficulty = interviewSelectionValue(difficulty, INTERVIEW_DIFFICULTIES);
  return <section className={styles.panel} aria-label="Interview configuration">
    <label className={styles.role}>Target role<input aria-label="Target role" aria-describedby="interview-role-character-count" aria-invalid={roleInvalid || undefined} type="text" value={role} onChange={event => onRoleChange(event.target.value)} maxLength={MAX_INTERVIEW_ROLE_LENGTH} placeholder="e.g. Senior Backend Engineer" required/><small id="interview-role-character-count" aria-live="polite" aria-atomic="true">{role.length}/{MAX_INTERVIEW_ROLE_LENGTH} characters</small></label>
    <label>Experience level<select aria-label="Experience level" aria-invalid={selectedExperience ? undefined : true} value={selectedExperience} required onChange={event => onExperienceChange(event.target.value)}>{!selectedExperience && <option value="" disabled>Choose an experience level</option>}{INTERVIEW_EXPERIENCE_LEVELS.map(value => <option key={value}>{value}</option>)}</select></label>
    <label>Difficulty<select aria-label="Interview difficulty" aria-invalid={selectedDifficulty ? undefined : true} value={selectedDifficulty} required onChange={event => onDifficultyChange(event.target.value)}>{!selectedDifficulty && <option value="" disabled>Choose a difficulty</option>}{INTERVIEW_DIFFICULTIES.map(value => <option key={value}>{value}</option>)}</select></label>
  </section>;
}
