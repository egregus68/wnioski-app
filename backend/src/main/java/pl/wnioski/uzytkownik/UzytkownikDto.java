package pl.wnioski.uzytkownik;

/** Dane użytkownika zwracane przez API (bez hasła). */
public record UzytkownikDto(
        String login, String imie, String nazwisko, String email, String dzial, Rola rola, boolean aktywny) {

    public static UzytkownikDto z(Uzytkownik u) {
        return new UzytkownikDto(
                u.getLogin(), u.getImie(), u.getNazwisko(), u.getEmail(), u.getDzial(), u.getRola(), u.isAktywny());
    }
}
