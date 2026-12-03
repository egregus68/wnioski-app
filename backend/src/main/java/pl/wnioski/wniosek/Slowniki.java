package pl.wnioski.wniosek;

import static pl.wnioski.wniosek.StatusWniosku.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reguły biznesowe wspólne dla walidacji i obiegu wniosków. */
public final class Slowniki {

    public static final List<String> DZIALY =
            List.of("IT", "Finanse", "HR", "Sprzedaż", "Marketing", "Administracja", "Logistyka");

    /** Typy wniosków, dla których wymagana jest kwota. */
    public static final Set<TypWniosku> TYPY_Z_KWOTA =
            Set.of(TypWniosku.ZWROT_KOSZTOW, TypWniosku.SPRZET, TypWniosku.SZKOLENIE);

    /** Typy wniosków, dla których wymagany jest okres. */
    public static final Set<TypWniosku> TYPY_Z_OKRESEM = Set.of(TypWniosku.URLOP, TypWniosku.SZKOLENIE);

    /** Dozwolone przejścia między statusami. */
    public static final Map<StatusWniosku, Set<StatusWniosku>> PRZEJSCIA = Map.of(
            SZKIC, Set.of(ZLOZONY),
            ZLOZONY, Set.of(W_REALIZACJI, ODRZUCONY),
            W_REALIZACJI, Set.of(ZAAKCEPTOWANY, ODRZUCONY),
            ZAAKCEPTOWANY, Set.of(),
            ODRZUCONY, Set.of());

    private Slowniki() {}
}
