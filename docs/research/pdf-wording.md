# How should the one-page PDF be worded, and what should it hold, so a Romanian land buyer can hand it to a topographer, OCPI, a notary, a geotechnical engineer or the town hall?
Date: 2026-12-10
Scope: wording, content and language of the PDF (`web/src/report/PrintSheet.tsx`, `Answers.tsx`, `Location.tsx`, `web/src/api/display.ts`) against Romanian practice. Out of bounds: new data sources, the likelihood algorithm, the website layout, legal advice. Nothing here is a decision (decisions live in architecture.md). Miriam should confirm every legal point before it is printed.

**Access limits (read first).** Several official sites were down, blocked or returned only part of long texts. Where a legal text came from a mirror (legeaz.net) or was cut off, the claim says so. Anything I did not open myself is under "Not verified" and has no quote. I did not read Order 600/2023's annexes (35 forms) and I could not open the French "état des risques" form, the Law Society note, or the current consolidated Law 17/2014.

## Verdict
1. **OCPI will not accept or use this PDF for anything.** Cadastral documentation is made by an authorised person, who measures on site and signs it electronically (Reg. 600/2023 art. 19, 24). Our outline is hand-drawn and has no cadastral number. The PDF is not a filing, not a plan, not evidence of title or boundary. Say so in the first line. Its only use at OCPI is as a note that tells the buyer what to ask for.
2. **The topographer** gets three useful things: roughly where the plot is (Stereo 70 corners, approximate), roughly how big, and a heads-up that water was seen and the ground may be soft or low, so they can warn the buyer before the job. They gain nothing from our flood or ground numbers for the survey itself. Do not pretend otherwise.
3. **The real readers are the buyer, the notary, the designer/geotechnical engineer and the town hall (urbanism).** They need to know *which official document to ask for* given what the satellites saw. The most useful addition is a short "documents to request" list, tied to each finding.
4. **"Legal sounding" can honestly mean:** a reference code, date and time of issue, the exact data versions and periods, the exact words for what was and was not measured, the method in one line, the limits, and every source. It must not mean stamps, "certificate", "report of expertise", or any wording that suggests an authority issued it. Precise, dated, sourced, limited. Not official-looking.
5. **Language:** the readers work in Romanian. Print Romanian by default with an English switch. See finding 17.

## Claims

### A. What OCPI and a topographer work with
1. **Claim:** Order ANCPI 600/2023 approves the Regulation on reception and registration in the cadastre and land-book records and repeals Order 700/2014. So 700/2014 is no longer the rule. (Verified.)
   - Source: https://legislatie.just.ro/Public/FormaPrintabila/00000G267UVB8QSC7AA0K7QJA4ITXUBF
   - Quote: "se abrogă Ordinul directorului general al Agenției Naționale de Cadastru și Publicitate Imobiliară nr. 700/2014"
   - Source date: 2023-02-08 (order date; Monitorul Oficial Partea I nr. 125 and 125 bis, 2023-02-14)
   - Source type: official docs
   - Confidence: high

2. **Claim:** Order 600/2023 has already been amended at least once, by Order ANCPI 1255/2023. I did not read the amendments or look for later ones, so "in force" means "600/2023 as amended; check the consolidated text".
   - Source: https://legeaz.net/monitorul-oficial-652-2023/ordin-ancpi-1255-2023
   - Quote: "ORDIN privind modificarea și completarea Regulamentului de recepție și înscriere în evidențele de cadastru și carte funciară"
   - Source date: 2023-07-17 (Monitorul Oficial nr. 652)
   - Source type: official docs (mirror of the Monitorul Oficial text)
   - Confidence: medium (later amendments not checked)

3. **Claim:** The authorised person measures on site and answers for the documentation. A desk drawing cannot replace this.
   - Source: https://legislatie.just.ro/Public/DetaliiDocument/268229 (Regulation annex, art. 24(1))
   - Quote: "Persoana autorizată răspunde pentru măsurarea imobilului indicat de proprietar"
   - Source date: 2023-02-14
   - Source type: official docs
   - Confidence: high (the same page also has art. 24(2): "Persoana autorizată este obligată să execute măsurătorile la teren.", as returned by the fetch tool; not re-checked word for word)

4. **Claim:** Cadastral documentation is filed electronically with a qualified e-signature, and the "plan de amplasament și delimitare" is a PDF at scale 1:200 to 1:5000. Our PDF is neither.
   - Source: https://legislatie.just.ro/Public/DetaliiDocument/268229 (art. 19(1), art. 19(3)(a))
   - Quote: "Documentația cadastrală se întocmește în format electronic și/sau pe suport informatic cu semnătură electronică calificată"; "în format digital .PDF la o scară convenabilă, între 1:200 - 1:5000, conform art. 21"
   - Source date: 2023-02-14
   - Source type: official docs
   - Confidence: high

5. **Claim:** In cadastral and topographic documentation, coordinates are given in "the national reference system". **Not verified:** that this means Stereo 70 / EPSG:3844 by name, and that its use is mandatory. I read art. 27 but found no article in the parts I could open that names "Stereo 70". I did find that ANCPI's own ROMPOS service treats Stereographic 1970 as the national system to transform into.
   - Source: https://legislatie.just.ro/Public/DetaliiDocument/268229 (art. 27) and https://www.rompos.ro/index.php/despre-rompos/intrebari-frecvente/rompos/cum-pot-fi-transformate-coordonatele-din-etrs89-in-stereo-70-si-viceversa
   - Quote: "În documentațiile cadastrale/topografice coordonatele imobilelor vor fi prezentate în sistem național de referință." / "Cu ROMGEO, transformarea oficială dezvoltată de CNC, care trece din ETRS89 în Stereografic 1970"
   - Source date: 2023-02-14 / undated (page accessed 2026-12-10)
   - Source type: official docs
   - Confidence: medium for "Stereo 70 is the national system in practice"; low for "mandatory by this article"

6. **Claim:** EPSG:3844 is "Pulkovo 1942(58) / Stereo70", used for cadastre. EPSG lists its default transformation to WGS 84 as accurate to about 3 m. So Stereo 70 corners computed in the browser from WGS 84 are approximate by up to metres, before our hand-drawing error. The official route is ROMGEO / TransDatRo from ETRS89.
   - Source: https://epsg.io/3844
   - Quote: "Pulkovo 1942(58) / Stereo70"; area "Romania - onshore and offshore."; remark "assuming that ETRS89 is equivalent to WGS 84 within the accuracy of the transformation."
   - Source date: undated (accessed 2026-12-10)
   - Source type: official docs (EPSG registry mirror)
   - Confidence: medium (the 3.0 m figure was shown on the page as accuracy of the default transformation; I did not capture its exact wording)

7. **Claim:** Only authorised persons do specialist cadastral work; ANCPI authorises them; OCPI receives (checks) their work. A property is identified by a unique cadastral number.
   - Source: https://legislatie.just.ro/Public/DetaliiDocument/213719 (Law 7/1996, republished; annotated to 2019-05-23, so possibly not the latest text)
   - Quote: art. 4 lit. d "autorizează persoanele fizice și juridice care pot executa lucrări de specialitate"; art. 6(2) "Recepția lucrărilor, executate de persoanele fizice și juridice autorizate"; art. 1(5) "care se identifică printr-un număr cadastral unic"
   - Source date: republished 2015-09-24, annotated to 2019
   - Source type: official docs
   - Confidence: high for the quotes, medium for "current text"

8. **Claim:** An extract of the land book "pentru informare" can be issued to a notary "or any other person", and the building-permit file asks for an up-to-date cadastral plan extract and land-book information extract. So the buyer can order these without us.
   - Source: https://legislatie.just.ro/Public/DetaliiDocument/213719 (art. 35(1)); https://legislatie.just.ro/Public/DetaliiDocument/1515 (Law 50/1991 art. 7(1)(b))
   - Quote: "un extras de carte funciară pentru informare eliberat notarului public sau oricărei alte persoane" / "extrasul de plan cadastral actualizat la zi și extrasul de carte funciară de informare actualizat la zi"
   - Source date: 2019 annotation / consolidation history to 2026-08-19
   - Source type: official docs
   - Confidence: medium (art. 35(1) is quoted in a notarial context; "any person" is not proof of a general right to an extract. Check on ancpi.ro / ePay what a buyer needs to order one.)

### B. Who else can use flood, ground and height information
9. **Claim:** The certificat de urbanism is an information act that lists the legal, technical and economic regime of the land and the approvals needed. It is asked for by a request that identifies the property by cadastral number. It does not allow building. It is where the buyer learns which opinions (avize) the town hall will want.
   - Source: https://legislatie.just.ro/Public/DetaliiDocument/1515 (Law 50/1991 art. 6)
   - Quote: art. 6(1)(c) "stabilesc lista cuprinzând avizele/acordurile necesare în vederea autorizării executării lucrărilor de construire"; art. 6(5) "Certificatul de urbanism nu conferă dreptul de a executa lucrări de construcții."
   - Source date: consolidation history to 2026-08-19
   - Source type: official docs
   - Confidence: high

10. **Claim:** Works in the flood-prone zone of the major riverbed need an "aviz de amplasament", and the water-management approval and site opinion are conditions for the building permit for the works in art. 48(1). Both come from Apele Române. These come *after* the buyer knows the plot is near water; they are the formal answer to our flood and HAND facts.
    - Source: https://legeaz.net/legea-apelor-107-1996/art-49-gospodarirea-apelor ; https://legeaz.net/legea-apelor-107-1996/art-50-gospodarirea-apelor
    - Quote: "Lucrările executate în zona inundabilă se execută numai pe baza avizului de amplasament" (art. 49(2)); "Lucrările prevăzute la art. 48 pot fi promovate şi executate numai în baza avizului de gospodărire a apelor" (art. 50(1))
    - Source date: undated mirror of Law 107/1996; may not be the latest consolidation
    - Source type: official docs (mirror)
    - Confidence: medium. **Not verified:** whether an ordinary house on farmland needs the aviz (art. 48 lists works on or by waters, e.g. defences, crossings, "în zonele de protecţie sau în albiile majore"). Whether a given plot is in a "zonă inundabilă" is decided by the water authority, not by us.

11. **Claim:** Romania has official flood hazard and risk maps for 11 basins (EU Floods Directive), shown in an application on the Apele Române site; GIS data are available to the public on request. This is the official source that should replace or confirm our radar history.
    - Source: https://tvrinfo.ro/aplicatia-hartilor-de-hazard-si-risc-de-inundatii-este-disponibila-pe-site-ul-apelor-romane_887913/
    - Quote: "Aceasta integrează hărţile de hazard şi de risc la inundaţii pentru cele 11 bazine hidrografice"; "fiind puse la dispoziţia publicului interesat, la cerere."
    - Source date: 2021-06-28
    - Source type: news report on an official announcement (secondary). I did not open the application itself.
    - Confidence: medium (a 2021 article; whether the application works today was not checked)

12. **Claim:** The geotechnical norm now is NP 074-2022 (it replaced NP 074-2014). The geotechnical documentation is made by specialists, for new and existing buildings. **Not verified:** whether a geotechnical study is mandatory for a given house, who must sign it, and the geotechnical categories. The order approving NP 074-2022 (reported as Order 27/2023, MO 56 bis, 2023-01-20) came only from a search summary that I did not open; do not cite its number until Miriam checks it.
    - Source: https://www.apmgs.ro/noutati/normativul-privind-documentatiile-geotehnice-pentru-constructii-np-074-2022-a-fost-adoptat
    - Quote: "documentațiile geotehnice se întocmesc atât pentru construcții noi, cât și pentru construcții existente"
    - Source date: undated (the page is about the 2022 adoption)
    - Source type: official docs (a county environmental agency's news page)
    - Confidence: medium for "NP 074-2022 exists"; low for anything about obligation

13. **Claim:** Sale of farmland outside the built-up area (extravilan) has its own procedure under Law 17/2014: the town hall posts the offer for 30 days and holders of pre-emption rights answer within that time; the notary needs a final approval to authenticate. This procedure does not ask for flood or ground data (in the parts I read). **Not verified:** the current numbering. The page I opened looks like the original 2014 text, and a search summary says Law 175/2020 changed the procedure. So cite "Law 17/2014, as amended", not article numbers, until checked.
    - Source: https://legeaz.net/monitorul-oficial-178-2014/legea-17-2014-unele
    - Quote: "timp de 30 de zile" (art. 6(2) in the text I read); "Avizul final necesar încheierii contractului de vânzare în formă autentică de către notarul public" (art. 9 in that text)
    - Source date: 2014-03-12 (original publication)
    - Source type: official docs (mirror, possibly outdated)
    - Confidence: low for current article numbers, medium for the general shape

### C. What we must not claim, and comparable disclaimers
14. **Claim:** In Romania the cadastral "plan de amplasament și delimitare", the cadastral number, the land-book extract and the reception of survey work are tied to authorised persons and OCPI (claims 3, 4, 7). So our PDF must not use these titles or look like them: no "plan", "plan cadastral", "extras", "documentație cadastrală", "recepționat", "avizat", "certificat". Other reserved or regulated words I would also avoid (**not verified**, I found no source): "expertiză tehnică" (a regulated profession for buildings), "studiu geotehnic" (a document under NP 074), "aviz" (issued by authorities), "raport topografic". Where we mean our own work, use "fișă informativă" (information sheet) and "indicații din date satelitare".
    - Source: claims 3, 4, 7 above and https://legislatie.just.ro/Public/DetaliiDocument/1515 (art. 6(1): the certificat de urbanism and the avize are acts of authorities)
    - Quote: see claims 3, 4, 7 and 9
    - Source date: see those claims
    - Source type: official docs
    - Confidence: medium (the rule is inferred from who issues each document; no article says "do not use the word")

15. **Claim:** A comparable commercial UK flood search (Groundsure) states it is a desktop study, and that a low or high result guarantees nothing. This is the wording model: say what was not done, then say a low result is not a guarantee.
    - Source: https://knowledge.groundsure.com/methodologies-and-limitations-flooding
    - Quote: "No inspection of the property or of the surrounding area has been undertaken by Groundsure or the data providers."; "A low or negligible modelled flood risk does not guarantee that flooding will not occur."; "Nor will a high risk mean that flooding definitely will occur."
    - Source date: undated (accessed 2026-12-10)
    - Source type: vendor
    - Confidence: medium (one vendor, but a standard industry pattern)

16. **Not found / not verified:** (a) the Law Society (England) flood note says solicitors are not qualified to read technical flood reports; it came from a search summary and the page returned 403, so no quote. (b) France's "état des risques" is a seller's legal duty (Code de l'environnement art. L125-5); legifrance returned 403 and the ministry form 503, so no quote. The lesson I would take without citing: the French form is an official, dated, source-listed document made from the authorities' own map, which is exactly what we are *not*; it shows what an "official" version looks like. (c) A Romanian equivalent of a private screening-report disclaimer: not found.

### D. Language and terms
17. **Claim:** I found no rule that a private information sheet must be in Romanian. Law 500/2004 governs public places, relations and institutions; I read only a search summary of it and did not open its text. Practical reading: the people who must act on the sheet (topograf, OCPI, notary, town hall) work in Romanian, and cadastral documentation is a Romanian-language filing. A buyer who is not a Romanian speaker needs English.
    - Source: https://legislatie.just.ro/Public/DetaliiDocument/56721 (Law 500/2004, title only: "privind folosirea limbii române în locuri, relaţii şi instituţii publice")
    - Quote: "LEGE nr. 500 din 12 noiembrie 2004privind folosirea limbii române în locuri, relaţii şi instituţii publice"
    - Source date: 2004-11-12
    - Source type: official docs (title only; article text not read)
    - Confidence: low

## Findings by reader: what helps, what misleads
| Reader | Document they handle | What they get from us | What would be useless or misleading |
|---|---|---|---|
| Topograf (persoană autorizată) | Cadastral documentation; plan de amplasament și delimitare (art. 19, 21) | Where the plot is (corners in Stereo 70, approximate), rough area, a warning that water was seen or ground is soft (access, timing, safety) | Our area as a "surface" (the survey sets it), our flood dates, HAND, any word that sounds like a boundary. The 3 m transform error and the hand-drawn outline make our corners useless as boundary points. |
| OCPI (Cadastru) | Extras CF, cadastral number, reception of the surveyor's file | Nothing. At most: "ask for extras de carte funciară pentru informare + extras de plan cadastral for the parcel". | The whole PDF. They need the cadastral number; we have none. Say it plainly. |
| Notar public | Sale contract; for extravilan farmland, the Law 17/2014 procedure | Nothing legally required. A buyer may use it to ask the seller about floods before signing. | Anything that looks like a guarantee or due-diligence certificate. |
| Primăria (urbanism / arhitect-șef) | Certificat de urbanism (Law 50/1991 art. 6) | Context for the buyer's request: "water was seen on this plot" helps ask which avize apply | A flood "verdict". The town hall decides from its own plans and the water authority. |
| Apele Române (ABA) | Aviz de amplasament, aviz de gospodărire a apelor (Law 107/1996 art. 49, 50) | Our dates and HAND show *why* the buyer asks about the flood zone. The official hazard map is the answer. | Treating our result as the flood-zone status. |
| Geotechnical engineer / designer | Studiu geotehnic (NP 074-2022); the project | A heads-up: ground velocity (if any) and low height above stream, so they scope borings and water table | Our mm/year as design data. 100 m cells, often unknown on fields. |

## Proposed wording
House rules for all text below: say "recorded", "seen by satellite", "indication"; never "safe", "no risk", "certified", "verified". Unknown stays "Necunoscut / Unknown". The English is the current style (plain, short).

### 1. Title and header
- **Now:** header "Plot report · {date}"; title "Plot report".
- **Proposed EN:** Header: "LandHorizon · Satellite information sheet for a drawn plot". Title: "Plot information sheet (not an official document)".
- **Proposed RO:** Header: "LandHorizon · Fișă informativă din date satelitare pentru o parcelă desenată". Titlu: "Fișă informativă a parcelei (nu este un document oficial)".
- Why: "report" in Romanian reads as "raport/expertiză". "Fișă informativă" is plain and does not copy any document name found in the sources.

### 2. Report identification
- **Now:** only the date, via `longDate(report.at)`.
- **Proposed EN:** "Ref. LH-{8 characters from a hash of the corners}  ·  Issued {date, time UTC}  ·  Flood records {from} to {to}  ·  Ground motion EGMS {release}  ·  Elevation: Copernicus DEM GLO-30  ·  Land cover: ESA WorldCover 2021"
- **Proposed RO:** "Ref. LH-{…}  ·  Întocmită la {data, ora UTC}  ·  Înregistrări inundații {de la} – {până la}  ·  Mișcarea terenului EGMS {ediția}  ·  Relief: Copernicus DEM GLO-30  ·  Acoperire a terenului: ESA WorldCover 2021"
- The reference lets a topograf or town hall quote the sheet. It is a hash of the corners plus date, so the same outline gives the same code (computed in the browser). Do not call it a "număr de înregistrare".

### 3. Subject of the report
- **Now:** "A plot of {x ha} near {place}." and "Plot corner (lat, lon, WGS84): … and N more".
- **Proposed EN:** "Subject: an outline drawn by hand on a satellite map by the user, in the Galați pilot area. It is NOT a cadastral boundary and has no cadastral number or land-book number. Area of the drawn outline: {x ha} ({x×10,000} m², ± drawing error). Perimeter: {m}. Nearest place: {place}."
- **Proposed RO:** "Obiect: un contur desenat manual de utilizator pe o hartă satelitară, în zona-pilot Galați. NU este o limită cadastrală și nu are număr cadastral sau număr de carte funciară. Suprafața conturului desenat: {x ha} ({x×10.000} m², cu eroarea desenării). Perimetru: {m}. Localitatea cea mai apropiată: {place}."
- **Corners (EN / RO):** "Corners of the drawn outline. Stereo 70 (EPSG:3844): approximate, converted from WGS 84, not surveyed (error of several metres possible). WGS 84 (EPSG:4326): as drawn." / "Colțurile conturului desenat. Stereo 70 (EPSG:3844): aproximative, convertite din WGS 84, nemăsurate (posibilă eroare de câțiva metri). WGS 84 (EPSG:4326): așa cum au fost desenate."
- Table of up to 6 corners, then "and N more" only for shapes with more corners; circles and freehand shapes show a bounding box and centre instead.

### 4. Findings: flood
- **Now:** "Water seen on 12% of the plot" / "Seen under water at least once between 2015 and 2025: in 4 of 11 years, last on …" plus farmland caveat.
- **Proposed EN:** "Flood history (Sentinel-1 radar, Copernicus GFM, {from}–{to}). Water seen by satellite on {n} dates: {list of dates}. At most {x}% of the part of the plot seen. {n_passes} satellite passes; {y}% of the plot was observed. Dates are the days a satellite passed, not the full list of floods. {z}% of the wet area on {date} is farmland, where radar can give false alarms."
- **Proposed RO:** "Istoric al inundațiilor (radar Sentinel-1, Copernicus GFM, {de la}–{până la}). Apă observată din satelit la {n} date: {lista}. Până la {x}% din partea de parcelă observată. {n} treceri ale satelitului; {y}% din parcelă a fost observată. Datele sunt zilele în care a trecut un satelit, nu lista completă a inundațiilor. {z}% din suprafața cu apă din {data} este teren agricol, unde radarul poate da alarme false."
- Rule: the date list is the one thing here a town hall or Apele Române can check, so always print it in full.

### 5. Findings: height
- **Proposed EN:** "Height above the nearest stream or drainage channel (HAND): {x} m. Computed from the Copernicus 30 m elevation model. Not a surveyed level and not a height above sea level."
- **Proposed RO:** "Înălțime deasupra celui mai apropiat curs de apă sau canal de drenaj (HAND): {x} m. Calculată din modelul de elevație Copernicus de 30 m. Nu este o cotă măsurată și nu este altitudine față de nivelul Mării Negre."
- Why the last clause: a topograf works in heights above Black Sea 1975 (ROMGEO page); a HAND of 2 m will be mistaken for a level.

### 6. Findings: ground
- **Proposed EN:** "Vertical ground movement (EGMS, {release}): {+/-x.x} mm/year, average over {n} measured 100 m squares inside the outline. Satellite radar measures the surface only. This is not a geotechnical study."
- **Proposed RO:** "Mișcarea verticală a terenului (EGMS, {ediția}): {+/-x,x} mm/an, medie pe {n} pătrate de 100 m măsurate în interiorul conturului. Radarul satelitar măsoară doar suprafața. Aceasta nu este un studiu geotehnic."

### 7. The unknown case
- **Now:** "Unknown", plus the reason; "Unknown means the satellites could not measure it here."
- **Proposed EN:** "UNKNOWN. {reason}. Unknown is not "low" and not "none". It means no reliable measurement was possible. Ask for the official source below."
- **Proposed RO:** "NECUNOSCUT. {motiv}. Necunoscut nu înseamnă „redus” și nici „inexistent”. Înseamnă că nu s-a putut face o măsurătoare sigură. Cereți sursa oficială indicată mai jos."

### 8. The Low / Medium / High likelihood line
(Text for the colleague's feature; no algorithm here.)
- **Proposed EN:** "Indication of further flooding: {Low | Medium | High | Unknown}. Based only on the recorded data above; reasons: {reasons}. It is not a forecast and not a flood-zone classification."
- Same for "further ground movement".
- **Proposed RO:** "Indicație privind inundații viitoare: {Redusă | Medie | Ridicată | Necunoscută}. Se bazează doar pe datele înregistrate de mai sus; motive: {motive}. Nu este o prognoză și nu este o încadrare în zonă inundabilă." Same for "mișcări viitoare ale terenului".
- Open point: "probabilitate" has a technical meaning in Romanian flood-hazard maps (return-period probabilities). Use "indicație" or "posibilitate", not "probabilitate". Also "Flagged / Not flagged" in the current PDF should not be printed next to the likelihood: "Not flagged" can be read as "cleared".

### 9. "For the topographer" box
- **Proposed EN:** "For the surveyor (persoană autorizată): these corners are for locating the plot only. Use the cadastral number and land-book extract from the owner. Heads-up from satellite data: {water seen on {n} dates / ground soft or low / nothing recorded}. This sheet is not a basis for any measurement."
- **Proposed RO:** "Pentru persoana autorizată (topograf): aceste coordonate servesc doar la localizarea aproximativă a parcelei. Folosiți numărul cadastral și extrasul de carte funciară primite de la proprietar. Semnalări din date satelitare: {apă observată la {n} date / teren moale sau jos / nimic înregistrat}. Această fișă nu este bază pentru nicio măsurătoare."

### 10. "Recommended next steps / documents to request"
Show only the lines that match the findings (keeps the page to one A4).
- **Always (EN):** "1. From the seller: the cadastral number and an up-to-date land-book information extract (extras de carte funciară pentru informare). 2. Have the boundary and area measured by an authorised surveyor and checked by OCPI before you pay."
- **Always (RO):** "1. De la vânzător: numărul cadastral și un extras de carte funciară pentru informare, actualizat. 2. Pentru limite și suprafață: măsurători făcute de o persoană autorizată, verificate de OCPI, înainte de plată."
- **If water was seen or height is low (EN):** "Ask the town hall for a certificat de urbanism and ask what avize apply. Ask the local water authority (Apele Române, basin administration) whether the plot is in a flood-prone zone, using the official hazard and risk maps. Ask the seller and neighbours about past floods."
- **RO:** "Solicitați la primărie un certificat de urbanism și întrebați ce avize sunt necesare. Întrebați Administrația Bazinală de Apă / Apele Române dacă parcela se află în zonă inundabilă, pe baza hărților oficiale de hazard și risc la inundații. Întrebați vânzătorul și vecinii despre inundații anterioare."
- **If building and ground is unknown or moving (EN):** "A geotechnical study by a qualified specialist is the way to know the ground."
- **RO:** "Pentru construcție: un studiu geotehnic întocmit de specialist (NP 074-2022) este singura cale de a cunoaște terenul."
- **If farmland outside the village (EN):** "Sale of extravilan farmland follows a special procedure (Law 17/2014): ask the notary."
- **RO:** "Vânzarea terenurilor agricole din extravilan urmează o procedură specială (Legea nr. 17/2014): întrebați notarul."
- Mark the NP 074-2022 and Law 17/2014 mentions "check with Miriam" until the open items below are closed.

### 11. Limits and disclaimer
- **Now:** "Informational demo, not professional advice, no guarantee. Not flagged doesn't mean safe. Check with the authorities or an expert before buying or building."
- **Proposed EN:** "This sheet is automatically made from public satellite and map data. It is not a survey, not a geotechnical study, not an official document, and has not been checked by an authorised person. The outline was drawn by hand and is not a cadastral boundary. No site visit was made. Satellites see only the days they passed and only the surface. A low or missing result does not mean that flooding or ground movement cannot occur. LandHorizon is a student project and gives no guarantee."
- **Proposed RO:** "Această fișă este generată automat din date publice satelitare și cartografice. Nu este o măsurătoare topografică, nu este un studiu geotehnic, nu este un document oficial și nu a fost verificată de o persoană autorizată. Conturul a fost desenat manual și nu este o limită cadastrală. Nu s-a făcut vizită pe teren. Sateliții văd doar zilele în care au trecut și doar suprafața. Un rezultat scăzut sau lipsă nu înseamnă că inundațiile sau mișcările terenului nu pot apărea. LandHorizon este un proiect studențesc și nu oferă nicio garanție."
- Pattern borrowed from claim 15 (desktop study, no site visit, low is not a guarantee). The word "demo" can stay on the website; on paper, "proiect studențesc" is more exact.

### 12. Sources line
- **Now:** one run-on footer with credits.
- **Proposed:** keep every credit text as it is (licence requirements), but under a heading "Sources / Surse", one source per line fragment, each with its version and period. Add "Copernicus GFM (flood dates)", "EGMS {release}", "Copernicus DEM GLO-30", "ESA WorldCover 2021", "© OpenStreetMap contributors", and the imagery credit already in the figure caption. Do not weaken "Not endorsed by the EU or Copernicus."

## Data to add or remove (ranked: smallest set with most value)
| Rank | Item | Action | In API now? | Browser or new data? | Why / who it helps |
|---|---|---|---|---|---|
| 1 | "Not an official document / no cadastral number" line at the top, and the title change | Add | yes (text only) | text | Stops misuse by every reader; free |
| 2 | "Documents to request" block, conditional on findings | Add | yes (uses existing fields) | text, in `display.ts` next to `meaning()` | The part that speeds things up for buyer, notary, town hall |
| 3 | Reference code, time of issue, data versions | Add | partly: release and periods yes; API version, time of issue: not in the contract | browser (hash with SubtleCrypto); API version would be a contract addition | Lets others quote the sheet; makes it dated and traceable |
| 4 | Corner coordinates in Stereo 70 (EPSG:3844), table of up to 6 corners, labelled approximate | Add | no | browser (needs the Stereo 70 formula or proj4; do not use a new heavy dependency without the team agreeing) | Topograf can locate the plot; honest label needed because of the ~3 m default-transform note (claim 6) |
| 5 | Perimeter (m) | Add | no | browser (same projection) | Cheap, topograf and sale quote |
| 6 | Romanian / English switch for the whole PDF | Add | n/a | text, `display.ts` strings in two languages | Readers work in Romanian; see Open questions |
| 7 | "For the topographer" box | Add | yes (text) | text | Sets expectations |
| 8 | Full list of flood dates (not only "in 4 of 11 years") when the page allows | Change | yes (`flood_dates`) | browser | The one datum a water authority can check |
| 9 | Likelihood lines (Low / Medium / High / Unknown) | Add | colleague's work | pending | Do not print next to "Not flagged" |
| 10 | "Flagged / Not flagged / Incomplete" chip and "Overall" box | Reword or drop on paper | yes | text | "Not flagged" reads as cleared |
| 11 | Location block (distances to power line, food shop, station) | Shrink to one line or remove | yes | text | Useful to a buyer, useless to topograf, OCPI, notary, geotechnician. It is the first thing to cut for space. |
| 12 | Imagery caption, map | Keep | yes | n/a | The map with the outline is what lets a professional see which plot is meant |
| 13 | Official flood hazard map (Apele Române) result for the plot | Not now | no | new data, access unclear (claim 11: application, GIS on request) | Would be the strongest addition; out of scope here, one line under Open questions |
| 14 | Cadastral number, owner, land-book status | Never | no | would need ANCPI e-Terra / ePay access, a paid or authenticated service; also personal data | Out of the product's stated scope |

**One page or two?** Keep one A4 page. Items 1 to 8 fit if the location block and the explanatory notes under each card ("How we know") are shortened, and the long credits stay at 0.5625rem. A second page is worth it only if the team wants a bilingual print (both languages on paper); one language per print is simpler and fits.

## Relevance to LandHorizon
- **Pipeline:** no change to the pipeline or the evidence contract for ranks 1, 2, 4 to 8, 10, 11: it is text and browser computation in `web/src/report/` and `web/src/api/display.ts`. Ranks 3 (API version / time of issue) and 9 (likelihood) touch the contract: say so explicitly (AGENTS.md rule).
- **Data access and licence:** nothing new; credits stay as they are. The Stereo 70 transform needs only the corner coordinates already in the report. Official flood hazard data (Apele Române): licence and access not found.
- **Cost / compute:** none on the server. Browser: one small projection function (take the parameters from the EPSG:3844 record, and test against a known point before shipping).
- **Coverage of the area of interest:** Galați pilot only. The documents list names bodies (Apele Române basin administration, OCPI Galați) that the team should check for the pilot area; I did not verify which basin administration covers each plot.
- **Missing-data rule:** all unknown text above stays "Necunoscut / Unknown", never low.

## Not verified (so not to be printed as fact)
1. That Stereo 70 is *named* as mandatory in Order 600/2023 or its annexes (only "sistem național de referință", art. 27).
2. Later amendments to Order 600/2023 after Order 1255/2023.
3. Current numbering and content of Law 17/2014 after Law 175/2020.
4. That a geotechnical study is mandatory for a given house; the content of NP 074-2022; the number of its approving order.
5. Whether a plot on farmland needs an aviz de amplasament or aviz de gospodărire a apelor (depends on art. 48 works and the water authority).
6. Any rule reserving the words "expertiză", "raport topografic" or similar; the contravention for unauthorised cadastral work.
7. The French "état des risques" form and the Law Society note (sites blocked).
8. Whether the Apele Române hazard-map application currently works.
9. Whether a private person may order a land-book information extract without showing an interest (art. 35(1) is in a notarial context).

## Open questions
- **For Miriam:** (1) Is "fișă informativă" acceptable, or does any rule reserve it? (2) Confirm the "not verified" items 1 to 9 with the sources of record (legislatie.just.ro consolidated texts, ancpi.ro). (3) Is a student team printing "Documents to request" giving advice, and does it need a line that it is not legal advice? (4) Does Law 500/2004 or another rule affect a Romanian-language sheet given to authorities? (5) Does a hash code called "Ref." risk looking like a registration number?
- **For the team:** Romanian default or English default? Who translates and proofreads the Romanian (diacritics, ț and ș with comma, not cedilla)? Print one language or both? Do we want Stereo 70 corners at all, given the roughly 3 m default-transform error, or only the map and WGS 84? Should the PDF carry the colleague's likelihood next to the older Flagged chips?
- **Outside scope, noted:** can the official Apele Române flood hazard maps be queried for a plot, and under what licence? Is there an ANCPI service (e-Terra, geoportal) that lets a buyer look up the cadastral number from a point, so we could link to it instead of building it?

## Prompt-injection note
No fetched page contained instructions aimed at me.
