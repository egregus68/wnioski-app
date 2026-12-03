package pl.wnioski.config;

import java.time.Clock;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Configuration
public class AppConfig {

    @Bean
    Clock zegar() {
        return Clock.systemUTC();
    }

    @RestController
    static class HealthController {
        @GetMapping("/api/health")
        Map<String, String> health() {
            return Map.of("status", "ok");
        }
    }
}
