package pl.wnioski.config;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serwuje zbudowany frontend Angulara (jeśli istnieje), z przekierowaniem tras SPA na index.html.
 * Dzięki temu aplikacja działa jako jeden proces pod jednym adresem.
 */
@Configuration
public class FrontendConfig implements WebMvcConfigurer {

    private static final Logger LOG = LoggerFactory.getLogger(FrontendConfig.class);

    private final Path katalog;

    public FrontendConfig(@Value("${app.frontend-katalog}") String katalog) {
        this.katalog = Path.of(katalog).toAbsolutePath().normalize();
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        Path index = katalog.resolve("index.html");
        if (!Files.isRegularFile(index)) {
            LOG.info("Brak zbudowanego frontendu w {} — serwowane jest tylko API.", katalog);
            return;
        }
        LOG.info("Frontend serwowany z {}", katalog);
        registry.addResourceHandler("/**")
                .addResourceLocations(new FileSystemResource(katalog.toString() + "/"))
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String sciezka, Resource lokalizacja) throws IOException {
                        Resource plik = lokalizacja.createRelative(sciezka);
                        if (plik.exists() && plik.isReadable()) return plik;
                        if (sciezka.startsWith("api/") || sciezka.startsWith("h2-console")) return null;
                        return new FileSystemResource(index);
                    }
                });
    }
}
