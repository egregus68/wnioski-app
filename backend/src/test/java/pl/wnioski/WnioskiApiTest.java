package pl.wnioski;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import pl.wnioski.uzytkownik.UzytkownicyService;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:testy;DB_CLOSE_DELAY=-1",
    "app.frontend-katalog=target/brak-frontendu",
    "app.dane-demo=true"
})
@AutoConfigureMockMvc
class WnioskiApiTest {

    @Autowired MockMvc mvc;
    @Autowired JsonMapper json;
    @Autowired UzytkownicyService uzytkownicy;

    private RequestPostProcessor jako(String login) {
        return user(uzytkownicy.loadUserByUsername(login));
    }

    private static Map<String, Object> pelne() {
        var d = new HashMap<String, Object>();
        d.put("typ", "szkolenie");
        d.put("tytul", "Kurs Angular zaawansowany");
        d.put("opis", "Szkolenie podnoszące kompetencje zespołu frontendowego.");
        d.put("priorytet", "wysoki");
        d.put("wnioskodawca", Map.of("imie", "Jan", "nazwisko", "Kowalski", "email", "jan@example.com",
                "telefon", "600 100 200", "dzial", "IT"));
        d.put("kwota", 2500);
        d.put("dataOd", "2027-01-10");
        d.put("dataDo", "2027-01-12");
        d.put("zalaczniki", List.of("oferta.pdf"));
        return d;
    }

    private MockHttpServletRequestBuilder zJson(MockHttpServletRequestBuilder b, Object tresc) {
        return b.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(tresc)).with(csrf());
    }

    private JsonNode utworz(String login, Map<String, Object> dane, boolean zloz) throws Exception {
        var res = mvc.perform(zJson(post("/api/wnioski"), Map.of("dane", dane, "zloz", zloz)).with(jako(login)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(res);
    }

    private org.springframework.test.web.servlet.ResultActions zmienStatus(String login, String id, String st)
            throws Exception {
        return mvc.perform(zJson(post("/api/wnioski/" + id + "/status"), Map.of("status", st, "komentarz", "ok"))
                .with(jako(login)));
    }

    @Test
    void bezLogowaniaZwraca401() throws Exception {
        mvc.perform(get("/api/wnioski")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.blad").value("Zaloguj się."));
        mvc.perform(get("/api/health")).andExpect(status().isOk());
    }

    @Test
    void logowanieIWylogowanie() throws Exception {
        mvc.perform(post("/api/auth/login").param("login", "jan").param("haslo", "zle").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.blad").value("Niepoprawny login lub hasło."));
        var sesja = mvc.perform(post("/api/auth/login").param("login", "jan").param("haslo", "Haslo123!").with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rola").value("WNIOSKODAWCA"))
                .andExpect(jsonPath("$.haslo").doesNotExist())
                .andReturn().getRequest().getSession();
        mvc.perform(get("/api/auth/me").session((org.springframework.mock.web.MockHttpSession) sesja))
                .andExpect(status().isOk()).andExpect(jsonPath("$.login").value("jan"));
    }

    @Test
    void zapisBezTokenaCsrfJestOdrzucany() throws Exception {
        mvc.perform(post("/api/wnioski").contentType(MediaType.APPLICATION_JSON).content("{}").with(jako("jan")))
                .andExpect(status().isForbidden());
    }

    @Test
    void walidacjaZlozeniaZwracaBledyPol() throws Exception {
        var dane = Map.<String, Object>of("typ", "urlop", "tytul", "Urlop letni");
        mvc.perform(zJson(post("/api/wnioski"), Map.of("dane", dane, "zloz", true)).with(jako("jan")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.szczegoly[*].pole").value(hasItem("opis")))
                .andExpect(jsonPath("$.szczegoly[*].pole").value(hasItem("wnioskodawca.email")))
                .andExpect(jsonPath("$.szczegoly[*].pole").value(hasItem("dataOd")));

        var zleDaty = pelne();
        zleDaty.put("dataDo", "2027-01-01");
        mvc.perform(zJson(post("/api/wnioski"), Map.of("dane", zleDaty, "zloz", true)).with(jako("jan")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.szczegoly[0].pole").value("dataDo"));

        mvc.perform(zJson(post("/api/wnioski"), Map.of("dane", Map.of("typ", "bzdura", "tytul", "Abcdef")))
                        .with(jako("jan")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void pelnyObiegZRolami() throws Exception {
        // jan: szkic → (kwota/okres nie dotyczą sprzętu) → edycja i złożenie
        var szkic = utworz("jan", Map.of("typ", "sprzet", "tytul", "Nowy monitor", "dataOd", "2027-01-01"), false);
        String id = szkic.get("id").asString();
        assertThat(szkic.get("status").asString()).isEqualTo("szkic");
        assertThat(szkic.get("numer").asString()).matches("WN/\\d{4}/\\d{4}");
        assertThat(szkic.get("dataOd").isNull()).isTrue();
        assertThat(szkic.get("autor").get("login").asString()).isEqualTo("jan");

        // cudzy szkic jest niewidoczny nawet dla rozpatrującego
        mvc.perform(get("/api/wnioski/" + id).with(jako("anna"))).andExpect(status().isNotFound());
        mvc.perform(get("/api/wnioski/" + id).with(jako("ewa"))).andExpect(status().isNotFound());

        mvc.perform(zJson(put("/api/wnioski/" + id), Map.of("dane", pelne(), "zloz", true)).with(jako("jan")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("zlozony"))
                .andExpect(jsonPath("$.kwota").value(2500));

        // po złożeniu: brak edycji/usuwania, wnioskodawca nie rozpatruje
        mvc.perform(zJson(put("/api/wnioski/" + id), Map.of("dane", pelne())).with(jako("jan")))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/wnioski/" + id).with(csrf()).with(jako("jan"))).andExpect(status().isConflict());
        zmienStatus("jan", id, "w-realizacji").andExpect(status().isForbidden());
        zmienStatus("ewa", id, "w-realizacji").andExpect(status().isNotFound());

        // anna rozpatruje
        mvc.perform(get("/api/wnioski").with(jako("anna")))
                .andExpect(jsonPath("$[*].id").value(hasItem(id)));
        zmienStatus("anna", id, "zaakceptowany").andExpect(status().isConflict());
        zmienStatus("anna", id, "w-realizacji").andExpect(status().isOk());
        zmienStatus("anna", id, "zaakceptowany")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.historia.length()").value(4))
                .andExpect(jsonPath("$.historia[0].status").value("szkic"))
                .andExpect(jsonPath("$.historia[1].status").value("zlozony"))
                .andExpect(jsonPath("$.historia[1].komentarz").value("Wniosek złożony"))
                .andExpect(jsonPath("$.historia[2].status").value("w-realizacji"))
                .andExpect(jsonPath("$.historia[3].status").value("zaakceptowany"))
                .andExpect(jsonPath("$.historia[3].autor").value("Anna Nowak"));
    }

    @Test
    void rozpatrujacyNieRozpatrujeWlasnegoWniosku() throws Exception {
        var w = utworz("anna", pelne(), true);
        zmienStatus("anna", w.get("id").asString(), "w-realizacji")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.blad").value("Nie możesz rozpatrywać własnego wniosku."));
        zmienStatus("admin", w.get("id").asString(), "w-realizacji").andExpect(status().isOk());
    }

    @Test
    void wnioskodawcaWidziTylkoWlasneWnioski() throws Exception {
        var ewy = utworz("ewa", pelne(), true);
        mvc.perform(get("/api/wnioski").with(jako("jan")))
                .andExpect(jsonPath("$[*].id").value(not(hasItem(ewy.get("id").asString()))));
        mvc.perform(get("/api/wnioski?status=bzdura").with(jako("jan"))).andExpect(status().isBadRequest());
    }

    @Test
    void kolejneNumeryIFiltrowanie() throws Exception {
        var a = utworz("jan", Map.of("typ", "inny", "tytul", "Karta parkingowa"), false);
        var b = utworz("jan", Map.of("typ", "inny", "tytul", "Klucz do sali"), false);
        int nrA = Integer.parseInt(a.get("numer").asString().split("/")[1]);
        int nrB = Integer.parseInt(b.get("numer").asString().split("/")[1]);
        assertThat(nrB).isEqualTo(nrA + 1);
        mvc.perform(get("/api/wnioski").param("q", "PARKING").with(jako("jan")))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(a.get("id").asString()));
        mvc.perform(delete("/api/wnioski/" + b.get("id").asString()).with(csrf()).with(jako("jan")))
                .andExpect(status().isNoContent());
    }

    @Test
    void zarzadzanieUzytkownikamiTylkoDlaAdmina() throws Exception {
        mvc.perform(get("/api/uzytkownicy").with(jako("anna"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/uzytkownicy").with(jako("admin"))).andExpect(status().isOk())
                .andExpect(jsonPath("$[*].login").value(hasItem("jan")));

        var nowy = Map.of("login", "piotr", "haslo", "Tajne1234", "imie", "Piotr", "nazwisko", "Zieliński",
                "email", "piotr@example.com", "dzial", "Logistyka", "rola", "WNIOSKODAWCA");
        mvc.perform(zJson(post("/api/uzytkownicy"), nowy).with(jako("admin"))).andExpect(status().isCreated());
        mvc.perform(zJson(post("/api/uzytkownicy"), nowy).with(jako("admin")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.szczegoly[0].komunikat").value("Taki login już istnieje."));

        mvc.perform(post("/api/auth/login").param("login", "piotr").param("haslo", "Tajne1234").with(csrf()))
                .andExpect(status().isOk());
        mvc.perform(zJson(patch("/api/uzytkownicy/piotr"), Map.of("aktywny", false)).with(jako("admin")))
                .andExpect(jsonPath("$.aktywny").value(false));
        mvc.perform(post("/api/auth/login").param("login", "piotr").param("haslo", "Tajne1234").with(csrf()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.blad").value("Konto jest nieaktywne. Skontaktuj się z administratorem."));

        mvc.perform(zJson(patch("/api/uzytkownicy/admin"), Map.of("rola", "WNIOSKODAWCA")).with(jako("admin")))
                .andExpect(status().isConflict());
    }
}
