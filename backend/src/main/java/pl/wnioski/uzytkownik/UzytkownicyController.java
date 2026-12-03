package pl.wnioski.uzytkownik;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Zarządzanie użytkownikami — tylko dla administratora (patrz SecurityConfig). */
@RestController
@RequestMapping("/api/uzytkownicy")
public class UzytkownicyController {

    private final UzytkownicyService service;

    public UzytkownicyController(UzytkownicyService service) {
        this.service = service;
    }

    @GetMapping
    List<UzytkownikDto> lista() {
        return service.lista();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    UzytkownikDto utworz(@RequestBody NowyUzytkownikRequest r) {
        return service.utworz(r);
    }

    @PatchMapping("/{login}")
    UzytkownikDto zmien(
            @PathVariable String login,
            @RequestBody ZmianaUzytkownikaRequest r,
            @AuthenticationPrincipal BiezacyUzytkownik ja) {
        return service.zmien(login, ja.login(), r);
    }
}
