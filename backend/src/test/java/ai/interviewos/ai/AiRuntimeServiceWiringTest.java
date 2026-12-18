package ai.interviewos.ai;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.lang.reflect.Constructor;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class AiRuntimeServiceWiringTest {
    @Test
    void explicitlyMarksTheProductionConstructorForSpringWhenTestConstructorsAlsoExist() {
        List<Constructor<?>> injectionConstructors = Arrays.stream(AiRuntimeService.class.getDeclaredConstructors())
            .filter(constructor -> constructor.isAnnotationPresent(Autowired.class))
            .toList();

        assertEquals(1, injectionConstructors.size());
        assertEquals(6, injectionConstructors.getFirst().getParameterCount());
    }
}
