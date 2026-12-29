# Carnet de franceză

Aplicație web pentru învățat vocabular francez, cu explicații în română. Se adaugă pe ecranul principal al telefonului din Safari.

- **Interfața**: pagină statică, găzduită pe GitHub Pages (acest repository).
- **Progresul**: Supabase (Postgres), cu reguli de securitate pe rânduri: fiecare cont își vede doar datele lui.
- **Fără internet**: aplicația pornește și salvează pe dispozitiv, apoi trimite progresul în cont.

## Ce face

- Cuvinte noi în fiecare zi, cu articol, exemplu și note pentru vorbitorii de română.
- Exerciții în care scrii cuvântul din memorie, completezi propoziții și asculți.
- Recapitulări la intervale tot mai mari, calculate pentru fiecare cuvânt cu algoritmul FSRS.
- Peste 6.000 de cuvinte și expresii, de la A1 la B2, pe categorii: substantive, verbe, adjective, adverbe, pronume, prepoziții, conjuncții, numere, expresii. Poți învăța o singură categorie.
- Tipare română–franceză și prieteni falși.
- Cuvinte proprii, statistici, copie de siguranță descărcabilă.

## Fișiere

- `index.html`, `css/app.css`, `js/app.js` – interfața și sesiunea de învățare
- `js/cuvinte-*.js` – vocabularul, pe niveluri; un cuvânt pe rând: `franceză|română|exemplu|traducere|notă|categorie`. Ultimele patru câmpuri pot lipsi.
- `js/srs.js` – programarea recapitulărilor și verificarea răspunsurilor
- `js/cont.js` – intrarea în cont și legătura cu Supabase; adresa și cheia vin din link (după `#`), nu stau în cod
- `sql/franceza.sql` – tabelul și regulile de acces
- `sw.js` – funcționarea fără internet
- `vendor/supabase.js` – biblioteca Supabase, inclusă local

Textul francez de la începutul rândului este și identificatorul cuvântului: dacă o schimbi, progresul pentru cuvântul acela pornește de la zero.

## Surse

Genul, formele de feminin și ordinea după frecvență au fost stabilite cu ajutorul [Lexique 3.83](http://www.lexique.org) (CC BY-SA 4.0) și [wordfreq](https://github.com/rspeer/wordfreq). Nivelurile A1–B2 ale cuvintelor adăugate sunt estimate după frecvență, nu sunt o listă oficială.
