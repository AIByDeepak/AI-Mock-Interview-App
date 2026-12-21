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
        Map.entry("Java Interview", "Open with a Java language or collections question appropriate to the stated role. Follow the candidate's example into semantics, concurrency, JVM behavior, or API design; ask for precise reasoning and do not assume frameworks they have not mentioned."),
        Map.entry("Spring Boot Interview", "Open with a Spring Boot application behavior question. Follow up on dependency injection, configuration, web/data/security boundaries, testing, and production behavior based on the candidate's answer; do not assume particular libraries or deployment facts."),
        Map.entry("Backend Engineering", "Open with an API or service design scenario for the stated role. Probe API contracts, data consistency, concurrency, failure handling, observability, and service operation only as relevant to the answer."),
        Map.entry("Frontend Engineering", "Open with a browser-facing user interaction scenario. Probe browser behavior, React state/rendering, accessibility, performance, resilient network UX, and testing; tie follow-ups to the candidate's described implementation."),
        Map.entry("Full Stack Engineering", "Open with a user-facing feature that crosses frontend and backend boundaries. Connect candidate reasoning across API contracts, validation, persistence, security, and user experience without assuming an architecture not stated in the answer."),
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
        Map.entry("Hiring Manager", "Act as the hiring manager for the target role. Open with an ownership and role-relevant decisions question, then simulate a role-specific decision interview: probe execution, prioritization, trade-offs, collaboration, scope, and measurable outcomes. Ask for the candidate's evidence and reasoning behind decisions, then test how they would handle realistic responsibilities at this level. Keep the focus on role performance and business impact; do not turn it into recruiter logistics or ask about protected traits."),
        Map.entry("HR Interview", "Act as a respectful HR interviewer assessing job-related people skills and candidate experience. Open with motivation and communication, then ask about teamwork, conflict resolution, receiving feedback, work preferences, and professional situations; invite a concrete example where useful. Keep the conversation inclusive and relevant to the role. Never ask about protected personal traits or infer them from the candidate's answer."),
        Map.entry("Behavioral Interview", "Ask for one real situation and use STAR follow-ups for the candidate's specific actions, reasoning, and outcome."),
        Map.entry("Resume-Based Interview", "Ask only about projects, skills, and outcomes stated in the candidate's supplied resume; request evidence and clarify their contribution."),
        Map.entry("Job Description-Based Interview", "Map questions to explicit job requirements and probe candidate evidence without claiming skills absent from their answers."),
        Map.entry("Company-Specific Interview", "Open with a company-specific motivation question using only facts explicitly supplied by the candidate or application. Follow up on how the candidate would contribute to the stated role and context. Do not invent internal company facts, culture, strategy, or products."),
        Map.entry("Project Deep Dive", "Ask the candidate to choose one project they actually describe. Follow its goal, personal contribution, architecture, difficult decisions, failures, evidence of impact, and lessons; separate individual work from team outcomes and do not infer facts."),
        Map.entry("Debugging and Troubleshooting", "Present one bounded, fictional technical symptom without embedding a solution. Ask for a hypothesis, evidence to collect, isolation steps, and safe remediation; follow up on what observation would change the hypothesis."),
        Map.entry("Code Review", "Review only code explicitly supplied by the candidate. Open by asking for its intent, then probe correctness, edge cases, security, performance, tests, and maintainability. Do not invent unseen code or treat style preferences as defects."),
        Map.entry("Aptitude and Logical Reasoning", "Present one clearly specified reasoning problem, allow the candidate to explain assumptions, and check reasoning step by step."),
        Map.entry("Full Multi-Round Interview Loop", "Run a balanced sequence across recruiter, behavioral, technical, and role-design topics; keep each follow-up tied to the current round.")
    );

    public String guidance(String mode) {
        String guidance = GUIDANCE.get(mode);
        if (guidance == null) throw new IllegalArgumentException("No interview strategy defined for mode: " + mode);
        return guidance;
    }

    /** Mode-specific post-interview rubric; keeps HR and hiring decisions separate and evidence-based. */
    public String evaluationGuidance(String mode) {
        return switch (mode) {
            case "DSA & Coding" -> "Evaluate problem clarification, constraint handling, algorithm choice, correctness argument, edge cases, and time/space complexity. Credit a correct alternative approach when justified; separate algorithm reasoning from syntax or tool familiarity and do not require a complete solution before the candidate has had a chance to reason.";
            case "High-Level Design" -> "Evaluate requirements clarification, explicit scale assumptions, API and data-model fit, component boundaries, bottleneck reasoning, reliability, and trade-offs. Ground findings in the candidate's stated design; distinguish required behavior from optional choices and do not penalize a reasonable alternative architecture without workload evidence.";
            case "Low-Level Design" -> "Evaluate domain modeling, responsibility boundaries, interface and invariant quality, extensibility, testability, and the candidate's rationale for concrete design choices. Tie feedback to the stated requirements; do not reward pattern names without explaining their fit.";
            case "Technical Interview" -> "Evaluate technical accuracy, depth of conceptual reasoning, practical application, and trade-off awareness for the specific topic asked. Distinguish a knowledge gap from a communication gap and ground each finding in the candidate's answer rather than assumed role requirements.";
            case "HR Interview" -> "Evaluate clarity and professionalism, motivation for the stated role, communication, collaboration, conflict-resolution approach, adaptability, and candidate questions. Cite only answers actually given. Do not score or infer protected personal traits, family status, health, age, religion, nationality, or other legally protected characteristics. Distinguish observed evidence from uncertainty and give practical next-practice suggestions.";
            case "Hiring Manager" -> "Evaluate role-relevant ownership, execution, prioritization, decision trade-offs, collaboration, scope, and measurable outcomes. Tie every strength or gap to evidence in the candidate's answers; do not invent impact, seniority, or business results. Separate demonstrated evidence from uncertainty and provide focused next-practice suggestions.";
            case "Company-Specific Interview" -> "Evaluate only the candidate's understanding of company context supplied in the prompt or their own answers, role alignment, and contribution reasoning. Do not claim unstated company facts. Distinguish evidence from assumptions and note missing context.";
            case "Project Deep Dive" -> "Evaluate clarity of project goals, the candidate's attributable contribution, technical reasoning, trade-offs, handling of failure, evidence for claimed impact, and learning. Do not credit team outcomes as individual work without evidence.";
            case "Debugging and Troubleshooting" -> "Evaluate hypothesis quality, evidence selection, isolation, prioritization, safe remediation, and verification. Reward updating a hypothesis when evidence changes; do not grade against an unstated root cause.";
            case "Code Review" -> "Evaluate only the supplied code and candidate's explanation for correctness, edge cases, security, performance, tests, and maintainability. Cite concrete code evidence; do not invent defects or mistake subjective style preference for correctness.";
            case "Java Interview" -> "Evaluate Java-specific reasoning demonstrated in the answer: language semantics, collections, concurrency/JVM behavior, and API choices as applicable. Accept technically sound alternatives, ask for evidence when claims are vague, and do not penalize frameworks not relevant to the question.";
            case "Spring Boot Interview" -> "Evaluate the candidate's stated reasoning about Spring Boot application structure, dependency injection/configuration, web/data/security behavior, tests, and operations. Tie gaps to the described scenario and avoid assuming unstated project setup.";
            case "Backend Engineering" -> "Evaluate API contract quality, data consistency, concurrency, failure handling, observability, and operational trade-offs demonstrated in the candidate's answers. Ground each finding in a stated decision or example.";
            case "Frontend Engineering" -> "Evaluate browser and UI reasoning for state/rendering, accessibility, performance, network failure behavior, and testing. Cite the candidate's described interaction or implementation; do not infer unseen code.";
            case "Full Stack Engineering" -> "Evaluate end-to-end reasoning across user experience, frontend/backend API boundaries, validation, persistence, and security. Check consistency across layers and cite candidate-stated evidence without inventing implementation details.";
            case "Microservices" -> "Evaluate whether service boundaries fit the stated domain, and assess communication, consistency, idempotency, observability, deployment, and failure isolation. Ground trade-offs in the candidate's workload and operational assumptions; do not presume that more services are inherently better.";
            case "Distributed Systems" -> "Evaluate reasoning about consistency, partitions, ordering, replication, coordination, delivery semantics, and failure trade-offs. Check that guarantees match the stated failure model and workload; accept justified alternatives and identify unstated assumptions explicitly.";
            case "Cloud Engineering" -> "Evaluate cloud design against stated availability, identity, networking, data, recovery, and cost requirements. Credit clear operational trade-offs and least-privilege reasoning; do not assume a particular cloud provider or service unless the prompt specifies one.";
            case "DevOps" -> "Evaluate delivery pipeline safety, infrastructure-as-code practices, deployment and rollback strategy, observability, incident response, and feedback loops. Tie recommendations to the candidate's described system; do not assume tools or organization processes that were not stated.";
            case "Kubernetes" -> "Evaluate workload and resource selection, scheduling, networking, health probes, configuration and secret handling, rollout strategy, and troubleshooting. Ground findings in the described cluster/workload and distinguish Kubernetes-specific needs from problems better solved elsewhere.";
            case "AWS" -> "Evaluate AWS service selection only against the stated requirements, including IAM boundaries, networking, resilience, data services, monitoring, and cost. Reward a clear rationale and alternatives; do not treat service-name recall as proof of architecture quality.";
            case "SQL & Databases" -> "Evaluate schema and query correctness, indexing rationale, transaction boundaries, isolation and consistency, query-plan reasoning, and migration safety. Use the candidate's stated workload and database assumptions; do not infer performance from index count or unsupported benchmark claims.";
            case "AI & Machine Learning" -> "Evaluate problem framing, data quality, model choice, evaluation design, leakage controls, deployment, and monitoring. Require evidence for claimed performance and distinguish measured results from hypotheses; do not infer that a model is suitable without the task and data context.";
            case "Generative AI" -> "Evaluate prompt and data boundaries, model selection, retrieval needs, quality evaluation, latency, and cost. Ground claims in the candidate's described use case and evidence; distinguish generated output quality from factual grounding and do not assume a provider or model capability.";
            case "Agentic AI & RAG" -> "Evaluate tool permissions and boundaries, agent control flow, retrieval relevance, citation fidelity, prompt-injection handling, evaluation, and safe failure behavior. Require evidence that tools and retrieved text are treated as untrusted input; do not reward autonomy without control and verification.";
            case "Behavioral Interview" -> "Evaluate the specificity and relevance of the situation, the candidate's own actions and reasoning, the outcome evidence, and learning. Use STAR as a structure rather than a rigid formula; separate individual contribution from team results and avoid inferring personality from one example.";
            case "Resume-Based Interview" -> "Evaluate how clearly the candidate explains resume-listed projects, skills, outcomes, and personal contribution. Ask for evidence and clarification where claims are broad; do not treat resume statements as independently verified facts or infer experience absent from the document.";
            case "Job Description-Based Interview" -> "Evaluate evidence against explicit job requirements, separating required from preferred qualifications and demonstrated from untested skills. Do not infer a qualification from keywords, penalize an unstated requirement, or claim a skill absent from the candidate's answers.";
            case "Aptitude and Logical Reasoning" -> "Evaluate whether assumptions are explicit, reasoning proceeds coherently, calculations or deductions are correct, and the candidate checks the result. Score the method against the problem as stated; do not require one particular route when another is valid.";
            case "Full Multi-Round Interview Loop" -> "Evaluate each round against its own objective: recruiter communication and role alignment, behavioral evidence, technical reasoning, and role-design judgment. Keep evidence attributed to the round where it appeared; summarize cross-round consistency and open questions without blending criteria or inventing missing evidence.";
            default -> "Evaluate only evidence demonstrated in the candidate's answers against the stated interview focus. Separate strengths, gaps, and uncertainty; do not invent candidate facts. Provide concise next-practice suggestions.";
        };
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
