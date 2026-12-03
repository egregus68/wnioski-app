package pl.wnioski.wniosek;

import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;
import pl.wnioski.blad.BladApi;
import pl.wnioski.uzytkownik.BiezacyUzytkownik;

@RestController
@RequestMapping("/api/wnioski")
public class WnioskiController {

    private final WnioskiService service;

    public WnioskiController(WnioskiService service) {
        this.service = service;
    }

    @GetMapping
    List<WniosekDto> lista(
            @AuthenticationPrincipal BiezacyUzytkownik ja,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String typ,
            @RequestParam(required = false) String q) {
        try {
            return service.lista(
                    ja,
                    status == null || status.isEmpty() ? null : StatusWniosku.zKodu(status),
                    typ == null || typ.isEmpty() ? null : TypWniosku.zKodu(typ),
                    q);
        } catch (IllegalArgumentException e) {
            throw BladApi.walidacja("Niepoprawne parametry filtrowania.", List.of());
        }
    }

    @GetMapping("/{id}")
    WniosekDto pobierz(@AuthenticationPrincipal BiezacyUzytkownik ja, @PathVariable String id) {
        return service.pobierz(ja, id);
    }

    @PostMapping
    ResponseEntity<WniosekDto> utworz(@AuthenticationPrincipal BiezacyUzytkownik ja, @RequestBody Zadania.Zapis z) {
        var w = service.utworz(ja, z);
        var adres = ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}").buildAndExpand(w.id()).toUri();
        return ResponseEntity.created(adres).body(w);
    }

    @PutMapping("/{id}")
    WniosekDto aktualizuj(
            @AuthenticationPrincipal BiezacyUzytkownik ja, @PathVariable String id, @RequestBody Zadania.Zapis z) {
        return service.aktualizuj(ja, id, z);
    }

    @PostMapping("/{id}/status")
    WniosekDto zmienStatus(
            @AuthenticationPrincipal BiezacyUzytkownik ja,
            @PathVariable String id,
            @RequestBody Zadania.ZmianaStatusu z) {
        return service.zmienStatus(ja, id, z);
    }

    @DeleteMapping("/{id}")
    ResponseEntity<Void> usun(@AuthenticationPrincipal BiezacyUzytkownik ja, @PathVariable String id) {
        service.usun(ja, id);
        return ResponseEntity.noContent().build();
    }
}
