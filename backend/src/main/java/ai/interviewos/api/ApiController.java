package ai.interviewos.api;
import java.util.List; import java.util.Map;
import org.springframework.ai.chat.client.ChatClient; import org.springframework.beans.factory.ObjectProvider; import org.springframework.beans.factory.annotation.Value; import org.springframework.http.HttpStatus; import org.springframework.web.bind.annotation.*; import org.springframework.web.server.ResponseStatusException;
@RestController @RequestMapping("/api") @CrossOrigin(origins="http://localhost:3000")
public class ApiController {
 private final ObjectProvider<ChatClient.Builder> clients; @Value("${OPENAI_API_KEY:}") String key;
 public ApiController(ObjectProvider<ChatClient.Builder> clients){this.clients=clients;}
 private static final List<String> MODES=List.of("DSA & Coding","High-Level Design","Low-Level Design","Technical Interview","Java Interview","Spring Boot Interview","Backend Engineering","Frontend Engineering","Full Stack Engineering","Microservices","Distributed Systems","Cloud Engineering","DevOps","Kubernetes","AWS","SQL & Databases","AI & Machine Learning","Generative AI","Agentic AI & RAG","Hiring Manager","HR Interview","Behavioral Interview","Resume-Based Interview","Job Description-Based Interview","Company-Specific Interview","Project Deep Dive","Debugging and Troubleshooting","Code Review","Aptitude and Logical Reasoning","Full Multi-Round Interview Loop");
 @GetMapping("/health") public Map<String,Object> health(){return Map.of("status","UP","aiConfigured",!key.isBlank(),"modes",MODES.size());}
 @GetMapping("/modes") public List<String> modes(){return MODES;}
 public record Turn(String mode,String role,String experience,String difficulty,String language,String answer){}
 @PostMapping("/interview/turn") public Map<String,String> turn(@RequestBody Turn t){if(t.mode()==null||!MODES.contains(t.mode()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unsupported interview mode");if(key.isBlank()||clients.getIfAvailable()==null)throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Configure OPENAI_API_KEY to enable live AI");String response=clients.getObject().build().prompt().system("Act as an empathetic professional interviewer. Ask one concise relevant follow-up. Do not invent candidate facts. Follow requested language.").user("Mode %s; role %s; experience %s; difficulty %s; language %s; response: %s".formatted(t.mode(),t.role(),t.experience(),t.difficulty(),t.language(),t.answer())).call().content();return Map.of("response",response==null?"Could you elaborate on your approach?":response);}
}
