# Danaco Pilot: Przegląd architektury

Schemat pokazuje główne części produktu i kierunek żądań. Pomija hosty, adresy i szczegóły realizacji. Opis części zawiera [wersja angielska](architecture.md).

```mermaid
flowchart LR
    U([Użytkownik])
    C0["Aplikacja mobilna"]
    C1["Hub biurowy"]
    C2["Rdzeń administracji"]
    U --> C0
    C0 --> C1
    C0 --> C2
```

Części produktu:

- Aplikacja mobilna
- Hub biurowy
- Rdzeń administracji
