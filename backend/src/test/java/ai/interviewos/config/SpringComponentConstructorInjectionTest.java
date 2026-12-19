package ai.interviewos.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.lang.reflect.Constructor;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.convert.ApplicationConversionService;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.stereotype.Component;

class SpringComponentConstructorInjectionTest {
    @Test
    void circuitBreakerServiceCanBeInstantiatedByASpringContext() {
        try (var context = new AnnotationConfigApplicationContext()) {
            context.getDefaultListableBeanFactory().setConversionService(ApplicationConversionService.getSharedInstance());
            context.register(ai.interviewos.ai.AiProviderCircuitBreaker.class);
            context.refresh();
            assertNotNull(context.getBean(ai.interviewos.ai.AiProviderCircuitBreaker.class));
        }
    }

    @Test
    void everySpringComponentWithMultipleConstructorsDeclaresExactlyOneRequiredInjectionConstructor() throws Exception {
        var scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(Component.class));

        Set<String> components = scanner.findCandidateComponents("ai.interviewos").stream()
            .map(candidate -> candidate.getBeanClassName())
            .collect(Collectors.toSet());
        assertFalse(components.isEmpty(), "The application component scan should find Spring-managed classes");

        List<String> ambiguousComponents = components.stream()
            .map(this::loadComponent)
            .filter(type -> type.getDeclaredConstructors().length > 1)
            .filter(type -> requiredInjectionConstructors(type).size() != 1)
            .map(Class::getName)
            .sorted()
            .toList();

        assertEquals(List.of(), ambiguousComponents,
            "Spring components with multiple constructors must mark exactly one required @Autowired constructor");
    }

    private Class<?> loadComponent(String className) {
        try {
            return Class.forName(className, false, getClass().getClassLoader());
        } catch (ClassNotFoundException exception) {
            throw new AssertionError("Could not load discovered Spring component " + className, exception);
        }
    }

    private List<Constructor<?>> requiredInjectionConstructors(Class<?> type) {
        return Arrays.stream(type.getDeclaredConstructors())
            .filter(constructor -> {
                Autowired annotation = constructor.getAnnotation(Autowired.class);
                return annotation != null && annotation.required();
            })
            .toList();
    }
}
