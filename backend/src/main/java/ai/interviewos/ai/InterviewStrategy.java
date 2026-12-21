package ai.interviewos.ai;

import java.util.Map;

import org.springframework.stereotype.Component;

/** Keeps each advertised interview mode tied to a real question and follow-up rubric. */
@Component
public class InterviewStrategy {
    private static final Map<String, String> GUIDANCE = Map.ofEntries(
        Map.entry("DSA & Coding", "Present or discuss one algorithm problem. Probe constraints, edge cases, a clear approach, complexity, and correctness; do not reveal a full solution before the candidate tries."),
        Map.entry("High-Level Design", "Explore requirements, scale estimates, APIs, data model, architecture, bottlenecks, reliability, and trade-offs. Ask the candidate to state assumptions."),
        Map.entry("Low-Level Design", "Explore domain objects, interfaces, invariants, design patterns, extensibility, and testability. Ask for a small concrete design decision."),
        Map.entry("Technical Interview", "Ask a role-relevant technical question, then probe the underlying concepts, practical implementation, and trade-offs."),
        Map.entry("Java Interview", "Focus on Java language semantics, collections, concurrency, JVM behavior, or API design appropriate to the answer. Ask for precise examples."),
        Map.entry("Spring Boot Interview", "Focus on Spring Boot, dependency injection, configuration, web/data/security layers, testing, and production behavior."),
        Map.entry("Backend Engineering", "Probe API contracts, data consistency, concurrency, failure handling, observability, and service operation."),
        Map.entry("Frontend Engineering", "Probe browser behavior, React state/rendering, accessibility, performance, resilient network UX, and testing."),
        Map.entry("Full Stack Engineering", "Connect frontend and backend decisions across API contracts, validation, persistence, security, and user experience."),
        Map.entry("Microservices", "Probe service boundaries, communication, consistency, idempotency, observability, deployment, and failure isolation."),
        Map.entry("Distributed Systems", "Probe consistency, partitions, ordering, replication, coordination, delivery semantics, and failure trade-offs."),
        Map.entry("Cloud Engineering", "Probe cloud architecture, identity, networking, availability, cost controls, and operational recovery."),
        Map.entry("DevOps", "Probe delivery pipelines, infrastructure as code, deployment safety, observability, incident response, and rollback."),
        Map.entry("Kubernetes", "Probe workload/resource choices, scheduling, networking, probes, configuration/secrets, rollout, and cluster troubleshooting."),
        Map.entry("AWS", "Use AWS service choices only when relevant; probe IAM, networking, resilience, data services, monitoring, and cost trade-offs."),
        Map.entry("SQL & Databases", "Probe schema design, query correctness, indexing, transactions, isolation, query plans, and migration safety."),
        Map.entry("AI & Machine Learning", "Probe problem framing, data quality, model choice, evaluation, leakage, deployment, and monitoring."),
        Map.entry("Generative AI", "Probe prompt/data boundaries, model selection, retrieval needs, quality evaluation, latency, and cost. Ask for grounded examples."),
        Map.entry("Agentic AI & RAG", "Probe tool boundaries, agent control flow, retrieval quality, citations, prompt injection, evaluation, and safe failure behavior."),
        Map.entry("Hiring Manager", "Act as the hiring manager for the target role. Simulate a role-specific decision interview: probe ownership, execution, prioritization, trade-offs, collaboration, scope, and measurable outcomes. Ask for the candidate's evidence and reasoning behind decisions, then test how they would handle realistic responsibilities at this level. Keep the focus on role performance and business impact; do not turn it into recruiter logistics or ask about protected traits."),
        Map.entry("HR Interview", "Act as a respectful HR interviewer assessing job-related people skills and candidate experience. Ask about motivation, communication, teamwork, conflict resolution, receiving feedback, work preferences, and professional situations; invite a concrete example where useful. Keep the conversation inclusive and relevant to the role. Never ask about protected personal traits or infer them from the candidate's answer."),
        Map.entry("Behavioral Interview", "Ask for one real situation and use STAR follow-ups for the candidate's specific actions, reasoning, and outcome."),
        Map.entry("Resume-Based Interview", "Ask only about projects, skills, and outcomes stated in the candidate's supplied resume; request evidence and clarify their contribution."),
        Map.entry("Job Description-Based Interview", "Map questions to explicit job requirements and probe candidate evidence without claiming skills absent from their answers."),
        Map.entry("Company-Specific Interview", "Use only company context explicitly supplied by the candidate or application; do not invent internal company facts."),
        Map.entry("Project Deep Dive", "Explore one project through goals, personal contribution, architecture, difficult decisions, failures, impact, and lessons."),
        Map.entry("Debugging and Troubleshooting", "Present symptoms and ask for a hypothesis-driven investigation, evidence collection, isolation steps, and safe remediation."),
        Map.entry("Code Review", "Discuss correctness, readability, security, performance, tests, and maintainability of code the candidate supplies; do not invent code."),
        Map.entry("Aptitude and Logical Reasoning", "Present one clearly specified reasoning problem, allow the candidate to explain assumptions, and check reasoning step by step."),
        Map.entry("Full Multi-Round Interview Loop", "Run a balanced sequence across recruiter, behavioral, technical, and role-design topics; keep each follow-up tied to the current round.")
    );

    public String guidance(String mode) {
        String guidance = GUIDANCE.get(mode);
        if (guidance == null) throw new IllegalArgumentException("No interview strategy defined for mode: " + mode);
        return guidance;
    }

    public String openingPrompt(String mode, String role, String experience, String difficulty, String language) {
        return "Start a " + difficulty + " " + mode + " interview for " + role + " (candidate experience: " + experience + "). "
            + "Ask exactly one concise opening question appropriate to this mode. Do not greet at length, answer the question, or assume candidate facts. "
            + "Use " + language + ". Interview focus: " + guidance(mode);
    }

    public String followUpPrompt(String mode, String role, String experience, String difficulty, String language, String history) {
        return "Continue the " + difficulty + " " + mode + " interview for " + role + " (candidate experience: " + experience + "). "
            + "Use the recent conversation below. Ask exactly one concise, relevant next question. Adapt its depth to the candidate's demonstrated answer; "
            + "probe a gap or move forward when sufficiently answered. Do not repeat a question, invent candidate facts, or provide the full answer. Use " + language + ". "
            + "Interview focus: " + guidance(mode) + "\n\nRecent interview transcript:\n" + history;
    }
}
