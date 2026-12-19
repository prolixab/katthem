# Tassportalen – sammanställning 5–19 december 2026

Sammanställningen bygger på projektets versionsanteckningar och ändringshistorik. Versionerna 0.6.087–0.6.104 finns i den publicerade kodhistoriken. Den publicerade sidan verifierades som 0.6.104 den 19 december. När sammanställningen skrevs var version 0.6.105 färdig lokalt och inväntade commit, push och publicering.

## Genomförda och publicerade uppdateringar

| Datum | Område | Vad som har förbättrats |
|---|---|---|
| 5 december | Bilder och historik | Kattbilder anpassas till 1200 px, med valbar fokuspunkt. Passhistorik anonymiseras efter tolv kalendermånader; summerade meriter och anonym statistik bevaras. |
| 5 december | Volontäröversikt | Kategorirutorna blev klickbara filter. Sökning och filter fungerar bättre på mobilen. |
| 6 december | Introduktion och utbildning | Tillfälligt godkännande av enskilda checklistpunkter. Kattakademin infördes som pilot med kursen Kattens kroppsspråk, källor, kunskapsfrågor och AI-illustrationer. Framsteg visas på profilen. Tillgång styrs via styrelseroll, SA eller Beta-testare. Lokal sakkunniggranskning av pilotmaterialet återstår. |
| 6 december | Adminöversikt och öppet hus | Utbildningsstatistik med klickbara personlistor, genomförandegrad och pågående utbildningar utan ändring på 30 dagar. Möjlighet att ställa in och återaktivera enskilda öppet hus utan att förlora bokningar. |
| 7–8 december | Flera katthem och volontärlista | Gemensam volontärlista för administratörer med flera hem, tydligare kopplingar mellan hem, bättre bokstavsgenvägar och listlayout. Fristående föreningars register hålls åtskilda. Menyn fick bättre utrymme. Onboardingguiderna uppdaterades. |
| 7–10 december | Incheckning och kommunikation | Förbättrad återanslutning av godkänd visningsdator och möjlighet att markera flera närvarande samtidigt. Bekräftelsemejl när någon bokar åt en volontär. Enklare Messenger-inmatning och möjlighet att välja bort vanliga passpåminnelser. Kritiska rutinpåminnelser kan markeras tydligt. |
| 9–11 december | Gränssnitt och användarstöd | Snabbare veckobyten med bakgrundsuppdatering och skydd mot försenade svar. Mer enhetlig grafisk profil. Manualen strukturerades efter arbetsuppgift med ämnesknappar och sökning. Praktisk information fick tydligare ordning. |
| 12 december | Introduktionsstatus och nya konton | Orange markering för nya volontärer fram till praktisk introduktion och godkännande, därefter neutral markering fram till grönstatus. Uppföljningsmejl till godkända nyregistreringar som ännu inte valt lösenord, och adminnotis efter fem dagar. |
| 14 december | Huskvarnas schema | Den 20 december blir vanliga arbetspass. Socialiseringsgruppen har sista tillfället den 27 december; därefter vanliga pass. Separat introduktion andra onsdagen varje månad kl. 18.30–19.30, med nästa tillfälle 13 januari 2027. |
| 15 december | Avbokningar och bemanning | Avbokningsstatistik för senaste tolv månaderna skiljer egna avbokningar från avbokningar via ansvarig. Vid avbokning när en person blir kvar inför ett pass inom sju dygn visas en kopierbar Messenger-text. Ingen automatisk sändning sker. Driftpaketeringen rättades. |
| 19 december | Aktivitetsgrupp | Separata aktivitetskonton med mejlad engångskod. Åtkomst till händelser och uttryckligen tilldelade moduler, exempelvis Kattakademin. Ingen åtkomst till dörrkod, vardagsrutiner eller privata volontärprofiler. Interna introduktions- och volontärsträffar ingår inte i aktivitetsgruppens händelselista. |
| 19 december | Intresseanmälan | Separat från nyregistreringen. Namn, telefon, e-post och födelseår används för närmaste introduktionsträff. E-post verifieras, påminnelse och manuellt utskick stöds, och uppgifterna gallras vid träffens slut. Uppgifterna ingår inte i säkerhetskopior. |
| 19 december | Statistik | Admin ser genomförda pass enligt profilens räknare, nya bokningsregistreringar, kvarvarande bokningar och avbokningar. Historisk registrering börjar vid införandet; äldre borttagna bokningshändelser kan inte återskapas. Passerade bokningar är inte bevis på fysisk närvaro eller arbetad tid. |

## Version 0.6.105 – tillägg färdiga vid sammanställningen

- Aktivitetsadministration och statistik använder samma sidram, meny, aktiva markering och katthemsväljare som övriga portalen.
- Publika aktivitets-, intresse- och registreringsformulär delar typsnitt, knappar och katthemmets färgtema. Grönt grundtema och sparat blått föreningstema behålls.
- Gemensamma fokusmarkeringar för tangentbord, mobilanpassade formulär och tabeller som rullas inom sin egen yta.
- Admin/SA kan skapa, namnge, kopiera och stänga kortlänkar under Aktiviteter och intresse → Kortlänkar.
- Kortlänkar stöder intresseanmälan, aktivitetsgruppen och nyregistreringen. Originallänkens behörigheter gäller fortfarande. Stängt eller bytt original gör kortlänken ogiltig. Inchecknings-, visnings- och lösenordslänkar kortas inte.
- Manual och dokumentation är uppdaterade.

## Kontroll och status

Den lokala slutkontrollen omfattar 247 godkända automatiska tester. Navigation, gemensam sidram, mobilvy samt skapande, kopiering och öppning av kortlänk har också kontrollerats i webbläsare med testdata. Verklig mejlleverans har inte provats i denna lokala kontroll. Publiceringsstatusen för 0.6.105 kontrolleras separat vid push.
