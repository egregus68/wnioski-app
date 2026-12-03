package pl.wnioski.uzytkownik;

public record NowyUzytkownikRequest(
        String login, String haslo, String imie, String nazwisko, String email, String dzial, Rola rola) {}
