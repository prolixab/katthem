# Katthemmet

Kräver Node.js 24 eller senare. Kör `npm ci` före första lokala starten för att installera det versionslåsta e-postbiblioteket. Docker installerar det vid bygget.

## Starta

Dubbelklicka på **Starta katthemmet.cmd**, eller kör `npm start` i denna mapp. Öppna http://127.0.0.1:3080. Stäng terminalen för att stoppa appen. Appen lyssnar bara på den här datorn.

Vid första starten skapas ett administratörskonto och ett volontärkonto med slumpade lösenord. Uppgifterna ligger i **data/lokala-konton.txt**. Byt lösenord under Mitt konto. Filen med startlösenorden uppdateras inte vid lösenordsbyte och kan därefter raderas.

## Driftsättning i Coolify

1. Skapa en applikation från detta Git-repository och välj **Docker Compose** som byggmetod. Använd rotmappen och `/docker-compose.yml` som Compose-fil. Compose bygger appens image med den befintliga Dockerfilen.
2. Koppla din HTTPS-domän till tjänsten **`katthem`**, internport **3080**, i Coolify. Låt Coolifys proxy hantera TLS och aktivera omdirigering till HTTPS. Compose exponerar endast internporten; ingen port publiceras direkt på servern.
3. Ange `APP_URL=https://din-domän.se` i Coolifys miljövariabler, med exakt den adress som användarna öppnar (utan sökväg). Variabeln är obligatorisk i Compose och produktionsstart kräver HTTPS. Övriga runtime-inställningar finns i Compose-filen. `.env.example` visar den enda variabel som behöver fyllas i. Vid fristående Docker Compose kan den kopieras till `.env`; lokal `npm start` läser inte `.env` automatiskt.
4. Compose skapar en **namngiven persistent volym** `katthem-data` med destination **`/app/data`**. Kontrollera den parsade lagringen i Coolify före första driftsättningen. Kör en instans på en server; använd inte flera repliker eller flera containrar samtidigt mot samma SQLite-fil. Vid manuella bind mounts måste katalogen vara skrivbar för containeranvändaren `node` (UID/GID 1000).
5. Driftsätt. Dockerfilens health check anropar `GET /healthz` på internporten och kontrollerar att databasen svarar. Endpointen kräver ingen inloggning.
6. Öppna Coolifys containerterminal och kör `cat /app/data/lokala-konton.txt` för att hämta de slumpade startlösenorden. Logga in som `admin@katthem.local`, byt lösenord och skapa riktiga volontärkonton. Inaktivera exempelfrivilligen `alex@katthem.local` och radera startlösenordsfilen när den inte behövs. Uppgifterna skrivs inte till applikationsloggen.

Sessionscookies får flaggan `Secure` i produktion. Skrivande API-anrop med en Origin-header måste matcha `APP_URL`; proxyheaders används inte för att avgöra tillåtet ursprung. Inloggningsbegränsningen gäller per direkt anslutande IP-adress, vilket bakom Coolifys proxy kan innebära en gemensam gräns på 15 försök per minut.

Verifiera efter driftsättning att inloggning, bokning och utloggning fungerar via HTTPS och att bokningarna finns kvar efter en omdriftsättning. För migrering av befintlig lokal data: stoppa båda instanserna, kopiera hela data-mappen till volymen, kontrollera ägarskap och starta sedan containern.

Compose hanterar volym, miljövariabler, omstartspolicy och avstängning; health check ärvs från Dockerfilen. Ta inte bort volymen vid omdriftsättning (`docker compose down -v` raderar data). Om appen redan körs som en Dockerfile-applikation måste befintlig data migreras till Compose-volymen före bytet, eftersom den får ett annat namn.

Konfigurationen följer Coolifys dokumentation för [Docker och Compose](https://coolify.io/docs/core/docker-and-containers), [applikationsinställningar](https://coolify.io/docs/applications/configuration/general) och [persistent lagring](https://coolify.io/docs/core/persistent-storage/storage-mounts/overview).

## Funktioner

- Inloggning med separata roller och lösenord lagrade med salt och scrypt.
- Veckoschema med automatisk påfyllning av pass kl. 08–12, 16–18 och 18–20 för 42 dagar från dagens datum.
- Bokning med rekommenderat tak på sju deltagare (fler kan boka efter bekräftelse), minst två volontärer per pass och skydd mot dubbla bokningar av samma pass och en bekräftelsefråga vid överlappande pass.
- Mina bokningar och avbokning fram till 24 timmar innan passet.
- Administratören kan lägga till och inaktivera volontärer, skapa och ställa in pass samt boka och avboka åt andra.
- Administratörens volontärlista visar genomförda pass. Bokningar på avslutade, ej inställda pass räknas; volontärer med minst 10 pass och helt genomförd introduktionschecklista markeras grönt. Manuell/importerad markering kräver också klar checklista. Detta är en beräkning utifrån bokningar, inte närvaroregistrering.
- CSV-export med semikolon som avgränsare. I Google Sheets: Arkiv → Importera → Ladda upp, välj filen och semikolon som avgränsare vid behov.

Söndagar 18–20 träffas socialiseringsgruppen för ordinarie uppgifter och socialiseringsträning med katterna. Volontärer anmäler sig via bokningen. Första söndagen varje månad är det öppet hus och passet 16–18 visas som inställt. Befintliga pass uppdateras automatiskt vid första starten med dessa regler. Bokningar behålls, även på inställda pass, så administratören kan kontakta berörda. En databaskopia sparas före uppdateringen som `data/schema-v1-backup.sqlite`.

## Data och säkerhetskopia

Det ursprungliga katthemmets data sparas i **data/katthem.sqlite**, katthemsregister och åtkomst i **data/shelters.sqlite** och övriga katthem under **data/shelters/<id>/**. Stoppa appen och kopiera data-mappen till en säker plats för en fullständig säkerhetskopia. CSV är en rapport och ersätter inte en databaskopia. Lägg inte databasen i en offentligt delad mapp.

I Coolify ligger samma filer i `/app/data` på den beständiga volymen. Volymen ersätter inte säkerhetskopior: stoppa applikationen före filkopiering, spara kopian utanför driftservern och prova återställning. Ta säkerhetskopia före uppdateringar. På en ny server återställs filerna till en volym med samma destination och skrivbehörighet före appstart.

Pass använder datorns lokala tid. Använd svensk tidszon på datorn. Inaktivering tar inte bort befintliga bokningar; administratören hanterar dessa i schemat. Inställning av ett pass bevarar passet och bokningarna i historiken men stoppar nya bokningar och påminnelser.

## Planerade funktioner – avvaktar

Samlad planeringslista, kompletterad 2026-12-13. Punkterna nedan är sparade för senare ställningstagande och är inte i sig beställningar på utveckling eller aktiverade funktioner. Befintliga delar av portalen ska inte förväxlas med dessa framtida utbyggnader.

- **Kattregister, journal- och placeringshistorik med jourhemsåtkomst:** en framtida modul där informationen följer katten mellan katthem, jourhem och adoption. Samla kattens identitet, placeringar, observationer, bilder, aktuella instruktioner, planerade veterinärbesök samt veterinärbedömningar och ordinationer med tydlig skillnad mellan källorna. Jourhem ska kunna läsa relevant information om just de katter som är placerade hos dem och rapportera exempelvis aptit, vikt och beteende. Registrering av given ordinerad medicin är en möjlig del att ta ställning till, inte en redan byggd funktion. Jourhemmets åtkomst ska upphöra när placeringen avslutas, medan historiken finns kvar för behöriga ansvariga. SA ska alltid ha åtkomst för support och felsökning. Övriga behörigheter, ansvar, dokumentationsflöde och gallring behöver beslutas före utveckling. Detta är inte ett färdigt veterinärjournalsystem.
- **Jourhem som egen kategori:** kategorin ska på sikt kunna styra tillgång till placerade katters uppgifter och visa vilket katthem som ansvarar för kontakten. En person kan vara både jourhem och bemanningsvolontär eller aktivitetsdeltagare, utan att kategorin i sig ger adminrättigheter. Dagens Messengergrupper fyller redan mycket av kontaktbehovet; kategorin ensam motiverar inte ett separat portalflöde. Den tydliga nyttan kommer med kattregistret och samlad historik: aktuella instruktioner och kontaktvägar, observationer, bilder, uppföljningar och veterinärbesök. Messenger kan behållas för samtal och snabb kontakt. Uppföljning för jourhem ska inte bygga på uteblivna bemanningspass. Relevanta utbildningar kan erbjudas senare; Kattakademins nuvarande pilotåtkomst ändras inte genom denna planering.
- **Aktivitetsgruppen och externa aktivitetskonton:** personer som hjälper till med event, insamlingar och andra intäktsaktiviteter ska på sikt kunna boka och avboka aktivitetspass utan att vara bemanningsvolontärer. Admin skapar aktivitet med beskrivning, tider och deltagarbehov och delar en särskild länk, exempelvis i Messenger. Externa deltagare anger namn och e-post och loggar in med en kort engångskod via mejl; exempelvis 15 minuters giltighet är ett förslag, inte ett fastställt krav. En känd volontäradress ska använda vanlig volontärinloggning och varken få denna inloggningsväg eller ett dubbelt aktivitetskonto. Tillfälliga deltagare får endast åtkomst till berörd aktivitet. Återkommande medlemmar kan tilldelas aktivitetsgruppen av admin och behålla samma aktivitetskonto med ny kod vid varje inloggning samt se gruppens kommande aktiviteter för båda hemmen. Gemensamma event ska ha en gemensam deltagarlista och bemanningsbehov. Ingen åtkomst till interna volontärprofiler, bemanningsschema eller annan intern volontärinformation ska följa med. Deltagandet påverkar inte grönmarkering eller volontärernas aktivitetsuppföljning. Admin ska kunna stänga delningslänkar och återkalla åtkomst. Övergång från externt konto till volontärkonto bör bevara historiken och stänga kodinloggningen. Kontolivslängd, sista anmälningsdatum, åtkomst efter event och gallring behöver beslutas. Messenger kan fortsatt användas för samtal; portalen håller ordning på anmälningar och avbokningar.
- **Adoptantregister:** tidigare diskuterad och uttryckligen avvaktad modul. Kattens namn under tiden på katthemmet och eventuellt nya namn, chipnummer, hona/hane samt ny ägare med telefonnummer ska kunna registreras. Sökning ska kunna filtreras, inklusive på ansvarig person som adopterade ut katten, för att kunna hitta egna förmedlade adoptioner. Åtkomst avses för styrelsen och särskilt tilldelade personer som arbetar med adoptioner; SA ska alltid ha åtkomst för support och felsökning. För övriga ska behörighet tilldelas uttryckligen, exempelvis genom en kryssruta. Modulen kan kopplas till kattens identitet och historik men ska ha egna åtkomstregler för adoptantens kontaktuppgifter. Detaljer om datalagring och gallring återstår.
- **Separat medlemsregister:** finns beskrivet längre ned som en möjlig framtida valbar modul med egna behörigheter, ändamål och gallringsregler. Det är inte aktiverat som ett föreningsmedlemsregister genom dagens volontärprofiler.

- **Tvåfaktorsverifiering med Microsoft Authenticator:** planerad förstärkning för admin och superadmin. Införande och aktivering avvaktas. Personliga tidsbaserade engångskoder har diskuterats som den enklare vägen. Pushgodkännande med nummermatchning är ett separat alternativ som behöver utredas tillsammans med Microsofts inloggningsplattform. Metod och införandedatum är inte beslutade. Återställning vid förlorad telefon och säker hantering av nycklar behöver ingå när funktionen utvecklas. Inget tvåfaktorskrav eller någon Microsoft-koppling är aktiverad genom denna planering.
- **Automatisk Google Sheets-synkning:** finns inte i den nuvarande basmodulen.

Återkommande personliga bokningar är redan införda. Schemat fylls automatiskt på sex veckor framåt. Befintliga vanliga pass och extra händelser kan ändras, och lösenordsåterställning finns på inloggningssidan.

## Verifiering

Kör `npm test` för integrationstester av autentisering, behörighet, bokning och datalagring. Testerna använder en separat tillfällig databas.

## Passantal, grönmarkering och volontärimport

Volontärer ser sitt eget antal genomförda pass under Mina bokningar och Mitt konto. Admin ser allas antal under Volontärer och Statistik och kan grönmarkera volontärer manuellt. Minst 10 genomförda pass och helt klar checklista ger automatisk grönmarkering. Manuell markering ersätter passkravet men kräver fortfarande klar checklista. Att ta bort en manuell markering tar inte bort den automatiska.

Under Volontärer → Importera volontärer (CSV) kan admin förhandsgranska och importera upp till 500 nya volontärer. Använd UTF-8, komma eller semikolon och rubrikerna `namn;e-post;grön`. Kolumnen `grön` är valfri och accepterar `ja` eller `nej`. Välj Grönmarkera alla i importen för att markera hela gruppen. Befintliga e-postadresser hoppas över. För nya adresser används första raden om samma adress upprepas i filen; senare rader hoppas över. Förhandsgranskningen och slutresultatet visar vad som importeras och hoppas över. Befintliga konton ändras inte. Nya volontärer väljer eget lösenord via välkomstmejlet. Om e-post är avstängd väntar utskicket.

## Lokal drift från Windows-nätverksenhet

Om repot ligger på en nätverksenhet används %LOCALAPPDATA%\Katthem\data för SQLite och startkonton. Befintlig data måste kopieras dit medan appen är stoppad; originalet kan behållas som arkiv. Använd den lokala datamappen för säkerhetskopior och för aktuella startuppgifter i lokala-konton.txt. DATA_DIR kan anges uttryckligen för annan lagring. Docker använder fortfarande /app/data.

## Administratörer, öppet hus och påminnelser

Admin kan skapa konton med rollen Administratör eller Volontär under Lägg till konto. Befintliga konton kan byta roll med en bekräftelse; egen roll och egen aktivering kan inte ändras. CSV-import skapar fortsatt endast volontärer.

Öppet hus är ett eget bokningsbart pass 11–15 första söndagen varje månad i det befintliga sexveckorsschemat. Volontärer bokar sig själva och admin kan boka åt andra. Ordinarie pass 16–18 är fortsatt inställt den dagen. Öppet hus fylls automatiskt på tolv månader framåt och kan inte skapas, flyttas eller tas bort manuellt. Överlappande personliga bokningar kräver en extra bekräftelse.

Alla pass har ett rekommenderat tak på sju personer. Den åttonde och senare bokningen kräver en uttrycklig extra bekräftelse, även via API och när admin bokar åt någon annan.

Admin ser aktiva volontärer som inte har ett genomfört pass under senaste kalendermånaden. Nya konton utan historik varnas först en månad efter registrering. För befintliga konton utan historik börjar denna period vid uppgraderingen. Beräkningen använder avslutade bokningar, inte faktisk närvaroregistrering.

På sidan visas egna bokade pass inom nästa dygn som påminnelser. E-postpåminnelser skickas via Resend när RESEND_API_KEY, EMAIL_FROM (verifierad avsändare) och APP_URL är konfigurerade. Compose vidarebefordrar dessa variabler; vid lokal start anges de i processens miljö. Avsändaradressen och API-nyckeln ska inte checkas in. Inställningar och eventuella sändningsfel visas under Systeminställningar → E-post och påminnelser.

Appen kontrollerar varje minut och vid start efter bokningar inom 24 timmar. En påminnelse skickas per bokning; sena bokningar påminns vid nästa kontroll. Avbokade, inställda och redan påbörjade pass samt inaktiva konton undantas. Leveranshistorik sparas i SQLite och en idempotensnyckel skyddar återförsök. Appen måste vara igång för att skicka. Admin kan även köra kontrollen direkt med Skicka påminnelser för nästa dygn. Inga riktiga e-postutskick gjordes under testerna.

Tekniska referenser: [Resend Send Email](https://resend.com/docs/api-reference/emails/send-email) och [idempotensnycklar](https://resend.com/docs/dashboard/emails/idempotency-keys).

### Massutskick och no-reply

Admin och superadmin kan öppna **Volontärer → Massutskick**. Urvalet gäller aktiva konton i det valda katthemmet. Filtrera på kategori, sök på namn eller e-post och välj enskilda personer eller alla visade. Läs igenom meddelandet och mottagarna innan du väljer Skicka mejl. Varje mottagare får ett separat mejl via katthemmets inställda e-postleverantör. Lokala konton och interna åtkomstalias kan inte väljas. En ändrad adress eller inaktiverat konto hoppas över vid utskick. Nedstängning mitt under leverans kan ge obekräftad status. Sådana försök skickas inte om automatiskt.

Alla utskick från portalen har en no-reply-rad i texten. Gmail och Resend använder fortsatt den konfigurerade avsändaradressen.

## Extra händelser, till exempel veterinärbesök

Admin skapar en händelse under Aktiviteter och intresse → Händelser → Skapa händelse med namn, datum, start, slut och information. Händelsen visas i veckoschemat och i listan Händelser under Aktiviteter och intresse. Volontärer kan boka sig och admin kan boka åt andra. Skapa admin och Gör till admin finns kvar.

Ändra / boka om bevarar deltagarnas bokningar. En flytt kräver extra bekräftelse om någon deltagare har en överlappande bokning. Vid tidsändring nollställs tidigare e-postpåminnelser för deltagarna, så nästa kontroll kan påminna om den nya tiden. Bokade deltagare får ändringsmejl via den aktiverade e-postkopplingen.

Ställ in händelse spärrar nya bokningar och påminnelser men behåller bokningshistoriken; den räknas inte som genomförd. En inställd händelse kan aktiveras igen med Boka om. Avslutade händelser kan inte ändras. Öppet hus ligger fast första söndagen i månaden kl. 11–15.

## Gmail på sidan

Under Systeminställningar → E-post och påminnelser → E-postinställningar kan admin spara Gmail-adress, ett Google-applösenord och sidans publika webbadress. Aktivera tvåstegsverifiering och skapa ett applösenord enligt [Googles instruktioner](https://support.google.com/mail/answer/185833?hl=sv). Spara, skicka ett testmejl och aktivera automatiska Gmail-påminnelser. Inställningarna börjar gälla utan omstart. Testmejl skickas bara efter att admin klickar Skicka testmejl.

Gmail använder TLS till smtp.gmail.com på port 465. Applösenordet krypteras med AES-256-GCM i data/email-settings.json; nyckeln ligger i data/email-secret.key. Båda filerna måste ingå i en skyddad säkerhetskopia av datamappen. Krypteringen skyddar inte mot någon som har tillgång till både nyckel och inställningsfil. Inget applösenord skickas tillbaka till webbläsaren. Tomt lösenordsfält behåller sparat lösenord; byte av Gmail-adress kräver ett nytt.

Sparade Gmail-inställningar ersätter Resend-konfigurationen. Avmarkera aktivering och spara för att pausa e-postutskicken. Databasens leveranshistorik förhindrar normala dubbletter; Gmail saknar Resends idempotensgaranti, så en oklar nätverkskvittens kan leda till en dubblett vid återförsök.

## Version 0.2.001

Versionsnumret visas längst ner på sidan. Paketversionen använder standardformatet 0.2.1, som visas som 0.2.001.

Admin kan sätta ett nytt lösenord för ett annat konto via Medlemmar → Volontärer & styrelse → Byt lösenord. Lösenordet kräver 10–200 tecken och bekräftelse i formuläret. Kontots samtliga sessioner avslutas när det sparas. Ingen e-post skickas; lämna det nya lösenordet direkt till personen. Eget lösenord ändras under Mitt konto.

## Version 0.2.002 – uppgradering av befintligt schema

De ursprungliga automatiska passen 08–10 och 17–19 uppdateras en gång vid start till 08–12 och 18–20. Eftermiddagspass 16–18 läggs till på dessa datum om de saknas. Söndagsreglerna tillämpas och boknings-ID samt konton bevaras. Endast pass med de ursprungliga namnen, tiderna och standardtexterna matchas; anpassade pass och händelser lämnas kvar. En databaskopia före tiduppgraderingen sparas i datamappen. Lokala och publicerade databaser är separata och synkas inte via GitHub. Driftsätt den nya koden för att uppgradera serverns befintliga schema. Hänvisningar till lokala startkonton och märkningen Lokal version visas inte längre i gränssnittet.

## Superadmin och admin (version 0.2.003)

Båda rollerna får hantera schema, bokningar, händelser, volontärer och lokala prototyper för kattinfo och medlemmar. Endast superadmin får skapa administratörer eller superadministratörer, ändra behörigheter, hantera administratörskonton och deras lösenord samt läsa eller ändra e-postinställningar. Admin kan skapa och hantera volontärkonton och byta volontärers lösenord. Undantaget från den generella rollhanteringen är samordnare: både admin och superadmin kan utse och ta bort samordnare via profilens särskilda knapp i ett katthem där de är administratörer. Båda kan starta en påminnelsekontroll utan att ändra e-postinställningar. Eget lösenord byts under Mitt konto; egen roll eller aktivering kan inte ändras i kontolistan.

En ny databas får ett lokalt startkonto med rollen superadmin. För en befintlig installation utan aktiv superadmin kan BOOTSTRAP_SUPERADMIN_EMAIL sättas till ett befintligt aktivt kontos e-postadress vid start; kontot befordras och gamla sessioner avslutas. Adressen väljs aldrig automatiskt. Ta därefter bort miljövariabeln. Den publicerade installationen ändras inte av lokala rolländringar.


## Version 0.2.004 – löpande schema och volontärstöd

### Automatisk påfyllning

Vid start, vid hämtning av schemat och varje minut kontrollerar appen att ordinarie pass finns för 42 dagar från dagens datum. Söndagsreglerna gäller även nya pass. Befintliga pass och bokningar bevaras. Ett flyttat eller inställt pass återskapas inte på sin ursprungliga plats. Påfyllningen sparar därför passens ursprung i databasen. Öppet hus fortsätter fyllas på tolv månader framåt.

### Redigera och ställa in

Admin och superadmin kan öppna ett vanligt pass eller en extra händelse och välja **Ändra / boka om**. Namn, datum, tider och information kan ändras. Deltagarnas boknings-ID behålls, och en tidsändring kräver extra bekräftelse om den krockar med en deltagares andra aktiva bokning. Avslutade pass och automatiskt öppet hus kan inte ändras. Ett inställt pass kan bokas om och återaktiveras efter samma kontroller.

**Ställ in** behåller pass och deltagare i historiken, spärrar nya bokningar och påminnelser och undantar passet från genomförda pass. Samma beteende gäller vanliga pass och händelser. Volontären ser kommande inställda egna pass under Mina bokningar. CSV-exporten har en statuskolumn för att skilja inställda och aktiva pass.

### Ändringsmejl

Ändrat namn, datum, tid eller information samt inställning och återaktivering köar ett mejl till varje aktiv bokad deltagare. Kön sparas i SQLite i samma transaktion som ändringen. Utskick försöks direkt och därefter varje minut. Misslyckade utskick och utskick som väntar på aktiverad e-post finns kvar efter omstart. Administration visar antalet väntande och misslyckade ändringsmejl. Utskick använder samma Gmail- eller Resend-koppling som påminnelserna. Inga mejl skickas när kopplingen är avstängd. Gmail kan vid oklar nätverkskvittens skicka en dubblett, precis som för påminnelserna.

### Glömt lösenord

På inloggningssidan finns **Glömt lösenord?**. Ett aktivt konto kan få en återställningslänk via den aktiverade e-postkopplingen. Länken gäller i 30 minuter och kan användas en gång. Endast en hash av länktoken sparas i databasen. Ett lyckat lösenordsbyte avslutar kontots alla sessioner och ogiltigförklarar övriga återställningslänkar. Även lösenordsbyte under Mitt konto eller genom admin ogiltigförklarar gamla länkar.

Svaret avslöjar inte om adressen finns. Begäran och bekräftelse begränsas till sammanlagt tio anrop per minut per anslutande IP-adress, och högst tre länkar per konto under 30 minuter. Bakom en proxy kan IP-gränsen delas av flera personer. Om e-post är avstängd eller inte fungerar behöver administratören hjälpa personen via det befintliga lösenordsbytet.

### Information, uppdatering och kalender

**Praktisk information** är en ny sida för inloggade användare med fält för adress och introduktion. Tillträde och nycklar ingår inte här; dörrkoden hanteras på bokningssidan i den andra upplagan. Rutiner och viktiga instruktioner finns analogt på katthemmet. Admin och superadmin kan fylla i och spara texten. Tomma fält visar att information kommer; inga riktiga uppgifter eller instruktioner har hittats på.

Schemat och Mina bokningar uppdateras var 30:e sekund när fliken är synlig, och när användaren återvänder till fliken. En öppen dialog skyddas från uppdateringen så att formulär inte skrivs över. Schemat har även **Uppdatera nu**.

**Lägg till i kalender** hämtar en ICS-fil för en egen aktiv bokning, med svensk tidszon och regler för sommar- och vintertid. Nedladdningen kräver inloggning och rätt till bokningen. Kalenderfilen är en kopia vid nedladdningstillfället, inte en prenumeration; ändringar i portalen uppdaterar inte automatiskt en redan importerad kalenderpost.

Kontaktvägen vid sena förhinder hanteras i den separata kommande uppdateringen. Ingen närvaroregistrering eller instämpling har lagts till.

### Verifiering

`npm test` kör befintliga integrationstester och nya tester för påfyllning, bevarade ändringar, mejlkö med återförsök, lösenordsåterställning och kalenderformat. Tester använder tillfälliga databaser och simulerad e-post; inga riktiga mejl skickas.

Rollen `admin` visas som **Styrelse** i gränssnittet. Behörigheterna är oförändrade; superadmin är fortsatt en separat roll.

Under introduktionen i Praktisk information finns en utfällbar manual anpassad efter inloggad roll. Volontärer får boknings- och kontohjälp, styrelsen även stöd för schema och volontärkonton, och superadmin dessutom hjälp med roller och e-postinställningar.

Styrelse/admin och superadmin kan lägga till **Extra information** på vanliga pass, händelser och öppet hus. Fältet är separat från den vanliga passbeskrivningen och syns i schemakortet och passdialogen. Det följer med i nya kalenderfiler och ändringsmejl. Öppna passet och välj Extra information; tom text tar bort tillägget. Öppet hus behåller sina fasta tider.

Överlappande bokningar tillåts efter uttrycklig bekräftelse, exempelvis morgonpass 08–12 och öppet hus 11–15. Detta gäller både egen bokning, bokning åt någon annan och flytt av ett bokat pass. API kräver `confirmOverlap: true` efter varningen. Bekräftelsen för minst sju deltagare är separat och båda kan behövas. Samma person kan fortfarande bara boka samma pass en gång.

På breda skärmar ligger pass med samma starttid på samma rad i veckovyn. Bemanningsbehov längre fram visas med orange text på passkortet.

Framtida pass inom de närmaste sju dagarna markeras röda i schemat om färre än två är anmälda. Inställda och redan påbörjade pass undantas. Röd markering har företräde framför tidsfärgen och bokningsbakgrunden; texten Du är bokad visar fortfarande egen bokning.

Introduktionsavsnittet har tagits bort från Praktisk information och redigeringsformuläret i väntan på eventuell checklista för nya volontärer. Adress och rollanpassad portalmanual finns kvar. Ingen checklista är införd.

Under Praktisk information finns Min första tid på katthemmet: en personlig introduktionschecklista med kryss som sparas automatiskt per inloggat konto i SQLite. Den omfattar trygghet, arbetet inklusive genomgång av sanering, katternas bemötande, portalen och avstämning. Kryss kan tas bort och finns kvar efter utloggning och omstart. Ingen närvaro eller instämpling registreras. Endast användarens egna kryss hämtas och ändras av API.

Den personliga introduktionschecklistan är tillgänglig under Praktisk information → Introduktion och stöd för alla inloggade, även gröna, godkända, styrelse, admin och superadmin. Mitt konto → Min introduktionschecklista leder till samma lista. Var och en fyller i sina egna punkter; sparade kryss bevaras. Admin och superadmin behåller grönstatus genom sin roll.

## Version 0.3.001

Medlemsregistret är tillgängligt för styrelse/admin och superadmin med kontaktuppgifter, medlemsstatus, styrelseroll och övriga ansvarsområden. Medlemsprofiler kopplas till inloggningskonton via användar-id. Medlemmar kan även finnas utan konto. Endast dessa roller får läsa och ändra profilerna.

Dörrkod visas vid schemat för inloggade användare; styrelse/admin och superadmin får ändra den. Dagens städning visas i passdialogen, inte på kalenderkortet. Sena avbokningar hänvisas till katthemmets bemanningsgrupp i Messenger, även i påminnelser.

Kattinfo ingår inte i denna version och har sparats separat som lokalt arkiv. Funktioner från 0.2.004–0.2.005, bland annat rullande schema, checklistan, kalenderfiler och ändringsmejl, behålls.

### Personlig kalenderprenumeration
Under Veckoschema och Mina bokningar finns Prenumerera på mina pass. Länken läggs till som en kalenderprenumeration (inte filimport). Varje aktivt konto har en egen slumpmässig, privat länk som visar dess aktuella bokningar med adress och arbetsuppgifter. Länken kan återkallas i samma dialog; en ny länk skapas nästa gång. Kalenderappen bestämmer hur ofta uppdateringar hämtas. Inaktiverade kontons länkar fungerar inte. Länkar är känsliga och ska inte delas. Lokala länkar fungerar endast på den lokala datorn; externa kalenderappar behöver en publicerad HTTPS-adress via APP_URL.

Kalenderexporter och prenumerationer innehåller en DISPLAY-påminnelse 12 timmar före varje pass (VALARM). Kalenderappen avgör hur importerade påminnelser hanteras. Restid och avresepåminnelser ställs in i kalenderappen; portalen beräknar inte restid. Informationssidan heter Praktisk information.

### Återkommande bokningar och bemanning (0.4.001)
Öppna ett framtida ordinarie pass och välj **Boka det här passet återkommande**. Bokningen gäller samma veckodag och klockslag. Välj varje, varannan eller var fjärde vecka och ett slutdatum inom det öppna schemat (högst sex veckor). Förhandsgranska innan bokning. Inställda eller saknade pass hoppas över och redan bokade pass behålls. Överlappningar och minst sju anmälda kräver separat bekräftelse. Hela bokningen sker i en transaktion och kräver ny förhandsgranskning om planen ändrats. Varje pass avbokas separat enligt vanliga regler; serien förlängs inte automatiskt. Styrelsen kan boka åt vald volontär.
Bemanning visas för admin och superadmin med en lista för kommande 42 dagar: färre än två bokade eller ingen grönmarkerad person. Även veckoschemat visar om en grönmarkerad person är bokad. Detta är planeringsstöd utan bokningsspärr. Rutinerade, manuellt gröna och administratörer räknas. Överlämning sker på whiteboardtavlan på plats, vilket också förklaras i Praktisk information och introduktionschecklistan. Ersättare hanteras i Messenger.

Efter varje automatiskt öppet hus skapas en separat bokningsbar Volontärsträff kl. 15–16. Admin och superadmin kan ändra Information om träffen samt flytta eller ställa in händelsen. Ursprungstillfället sparas så att en flyttad eller inställd träff inte återskapas vid omstart.

Admin och superadmin kan välja Bemanning → Skapa och planera pass → Skapa extra / återkommande pass. En gång skapar ett enskilt pass. Varje/varannan/var fjärde vecka tillsammans med slutdatum förhandsgranskar en serie (högst ett år). Befintliga pass med samma tid och inställda söndagspass hoppas över. Serien sparas atomärt och varje tillfälle kan sedan hanteras separat. Pass skapas utan att boka volontärer. Befintlig funktion för Extra information används.

Bemanning visar närmaste sju kalenderdagarna (idag och sex dagar framåt), med passerade pass bortfiltrerade och avdelare med veckonummer vid ny vecka. Bemanning, Volontärer, Anslagstavla och Systeminställningar har fällbara sektioner för sina respektive arbetsuppgifter. Öppna sektioner bevaras vid automatisk uppdatering under samma sidbesök.

### Samlat medlemsregister och volontärkonton (0.5.001)
Medlemmar samlar nu både profiler och kontohantering. Varje konto får en profil, eller kopplas till en befintlig profil med samma unika e-post. Kopplingen lagras med användar-id och behålls vid ändrad e-post. Medlemsuppgifter såsom telefon, medlemsnummer, styrelseroll och ansvar bevaras. Om flera profiler har samma e-post krävs manuellt val i medlemsformuläret. En medlem kan finnas utan konto; Skapa volontärkonto på profilen kopplar ett nytt konto direkt till just den profilen även om den tidigare saknat e-post. Namn och e-post synkas, medan bokningar och behörigheter behålls på kontot. Admin får inte ändra administratörers kontouppgifter via medlemsformuläret.
Födelsedatum är frivilligt och bara synligt för admin/superadmin tillsammans med övriga medlemsuppgifter. Volontärer visar födelsedagar idag och innevarande vecka (måndag–söndag), även över årsskifte; avslutade medlemskap utesluts. 29 februari visas den 29 februari under skottår. Kontoåtgärder har flyttats från Administration till Medlemmar; uppföljning av frånvaro ligger kvar. Samla in uppgifter ligger efter manualen i Praktisk information.

### Volontärer och medlemsmarkering (0.5.002)
Sidan heter Volontärer. Alla profiler är volontärprofiler; medlemskap i föreningen anges separat med Är medlem i föreningen. Befintliga profiler med medlemsnummer, medlemsdatum, stödmedlemsstatus eller styrelseroll behåller medlemsmarkering vid uppgraderingen. Kontorollen Admin är skild från styrelserollen i profilen. Överst finns en gemensam fällbar lista för Styrelse och administratörer, med styrelsen först och övriga admins därefter. Alla inloggade volontärer ser namn och roll, men inga kontaktuppgifter, födelsedatum, medlemsmarkeringar eller privata anteckningar. Endast admin och superadmin får den separata volontärslistan med sökning och filter för medlemskap, grönmarkering och kontostatus. Kontoåtgärder ligger på respektive volontärkort.

Admin och superadmin använder samma Bekräfta bokning och Avboka pass som volontärer, i knappraden längst ned i passdialogen. Självbokning använder alltid det inloggade kontot, oavsett vilken annan volontär som valts. Administrativa bokningar åt andra ligger separat. Alla ordinarie bokningsvarningar gäller.

På kalenderkortet kan admin och superadmin också bekräfta egen bokning direkt under Hantera pass. Knappen visas bara på framtida, ej inställda pass där personen inte redan är bokad. Samma kontroller för bemanning och överlappning används.

### Nyheter på startsidan
Admin och superadmin publicerar via Anslagstavla → Nyheter och anslagstavla. Välj 1, 3, 7, 14 eller 30 dagar eller ett eget slutdatum och klockslag. Publicering kräver framtida sluttid. Läsaren kan dölja varje nyhet, vilket sparas per konto i databasen och gäller på alla enheter. Sluttiden gäller oavsett om nyheten lästs. Redigering ger en ny version som visas igen. Nyheter kan avpubliceras; gamla versioner kan inte skriva över nyare ändringar. Startsidan visar publicerade, ej utgångna nyheter som läsaren inte dolt. Anslagstavlan visar alla aktuella publicerade nyheter oberoende av personliga döljningar.

Manualen i Praktisk information är samlad och uppdaterad i 0.5.007, med rollanpassade avsnitt för samtliga boknings-, kalender-, nyhets-, profil-, bemannings- och administrationsfunktioner. Samla in uppgifter ingår som ett fällbart avsnitt sist i manualen för admin och superadmin. Volontärer får enbart användarhjälpen.

Volontärprofiler har Katthem (namn/ort, frivillig text) och markeringen Har gått djurvårdsutbildningen. Utbildning visas på kort och profil samt som filter. Praktisk information visar en kontaktlista för inloggade med styrelsen och utbildade: namn, styrelseroll/uppdrag, utbildningsmarkering, katthem och telefon. Saknas telefon visas Kontakta via Messenger. Vilande/avslutade profiler och inaktiva konton utesluts. Andra privata fält som födelsedatum, adress och anteckningar delas inte i kontaktlistan.

Djurvårdsutbildade syns även i den gemensamma fällbara listan på Volontärer. Styrelsen visas först, därefter övriga administratörer och sedan utbildade volontärer utan dessa roller. Personer visas bara en gång; utbildningsmarkeringen visas även på utbildade styrelsemedlemmar och administratörer. För alla inloggade delas namn, roll och utbildningsmarkering i denna lista, utan att privata profiler eller kontaktfält läggs till där.

Den gemensamma listan på Volontärer visar även kontakttelefon för styrelsen, administratörer och djurvårdsutbildade. Saknas nummer visas Kontakta via Messenger, som i Praktisk information. Listan är fortsatt endast tillgänglig efter inloggning och delar inte födelsedatum, adress eller privata anteckningar.

Frivillig personlig Messenger-länk anges i volontärprofilen. Kontaktlistorna på Volontärer och Praktisk information använder länken om den finns; annars visas Kontakta via Messenger som text. Finns både telefon och länk visas båda. Bara HTTPS till m.me, messenger.com eller Facebooks /messages/t/-länkar accepteras. Tomt fält tar bort länken. Gruppens Messenger-länk läggs till separat senare. Manualen beskriver hur personlig länk anges och visas.

### Förberett CSV-intervall i e-postinställningar
Superadmin kan spara dagligen, varje vecka eller varje månad tillsammans med Gmail-inställningarna. Ingen automatisk CSV-export eller mejlsändning är aktiverad. Föreslaget innehåll inför aktivering är tre filer: volontarer.csv (konto-id, namn, e-post, behörighet, aktivt), schema.csv (pass-id, datum, start, slut, passnamn, typ, inställt), bokningar.csv (boknings-id, konto-id, pass-id). Föreslagen mottagare är enbart samma Gmail-adress som avsändaren. Lösenord, dörrkod, privata kalenderlänkar, e-postnycklar, födelsedatum, hemadress, telefon och privata profilanteckningar ingår inte. Detta är ett kompletterande exportunderlag, inte en komplett återställningsbackup.

### Automatiska CSV-utskick (0.5.013)
Funktionen är nu implementerad efter användarens uttryckliga godkännande av utskick för att återskapa volontärsinfo och kalender. Superadmin aktiverar den i E-postinställningar och väljer dagligen (24 timmar), varje vecka (7 dagar) eller varje månad (kalendermånad, datumet begränsas till månadens sista dag vid behov). Första utskicket planeras ett intervall efter aktivering; intervallet räknas efter senaste lyckade utskick. Byte av intervall eller Gmail-adress startar om planen. Mottagaren är fast samma Gmail-adress som avsändaren. Aktivering är avstängd som standard och ingen konfiguration aktiveras av koduppdateringen.
Åtta UTF-8/semikolonfiler tas i samma SQLite-lästransaktion: volontarer.csv, konton.csv, schema.csv, bokningar.csv, praktisk-info.csv, schema-ursprung.csv, volontarstraff-ursprung.csv och introduktion.csv. Kolumnnamnen motsvarar databasfälten. Privata profiluppgifter ingår enligt godkännandet; lösenord, dörrkod, e-postnycklar, sessioner och privata kalenderlänkar gör det inte. Formelliknande CSV-celler får ett inledande apostroftecken för säkrare kalkylarksöppning; vid teknisk återställning behöver denna exportkodning hanteras. Automatisk återimport finns inte. Uppgifterna möjliggör manuell återuppbyggnad men ersätter inte en komplett databasbackup.
Nästa körtid, senaste lyckade utskick och generiskt fel sparas i SQLite och visas bara för superadmin. Misslyckanden försöks igen tidigast efter en timme. Lyckade försök upprepas inte vid omstart. Samtidiga körningar i samma serverprocess delar ett jobb. Samma Message-ID används vid återförsök; ett avbrott efter SMTP-leverans men före databasmarkering kan ändå orsaka dubblett. Bilagor över totalt 15 MiB avvisas. Exporten skickas via sparad Gmail och inte via alternativ Resend-konfiguration.

Volontärskorten och grupperna med styrelse/admins/djurvårdsutbildade använder två kolumner även i smalare datorfönster; endast skärmar på högst 600 px går över till en kolumn. Kortens mellanrum och knappar är kompaktare för mindre scrollande vid redigering. Manualen är uppdaterad.

Volontärprofilens visning och redigering använder två kolumner i en bredare dialog. Kontakt och katthem ligger i vänsterkolumnen och Medlemskap och uppdrag till höger. På mobil används en kolumn. Det frivilliga Messenger-fältet finns i kontaktkolumnen. Manualen är uppdaterad.

### Anslagstavla och obligatorisk visningstid (0.5.016)
Alla inloggade har Anslagstavla i sidmenyn. Samma publicerade nyheter som på startsidan visas där, oberoende av personliga döljningar. Anslagstavlan har ingen Dölj-knapp och visar nyheten fram till dess sluttid. Publicering kräver ett aktivt val av antal dagar (1, 3, 7, 14 eller 30) eller eget slutdatum och tid; servern avvisar publicering utan framtida sluttid. Avpublicering av admin fungerar fortsatt i Administration. Äldre publicerade nyheter utan sluttid sparas som utkast vid uppgradering, med oförändrad text, och måste få en sluttid innan de kan publiceras igen. Manualen är uppdaterad.

### Gemensam volontärhantering (0.6.001)
Lägg till volontär och Redigera volontärprofil hanterar nu både personuppgifter och inloggning. Separata skapandeknappar och väljare för kontokoppling har tagits bort. Ny volontär kräver e-post och tillfälligt lösenord, med behörighet som superadmin kan välja. Äldre poster utan inloggning kan kompletteras i samma formulär. Gemensamma /api/volunteers-anrop sparar person och inloggning atomärt; befintliga lösenord, id och bokningar behålls. Ett nytt lösenord eller ändrad behörighet/aktivering avslutar tidigare sessioner. Befintliga admin-/superadminskydd gäller och egen roll/aktivering kan inte ändras där. Äldre API-vägar finns kvar för kompatibilitet och CSV-import. Manualen är uppdaterad.

Version 0.6.002: Volontärer blir gröna vid minst tio genomförda bokningar och komplett introduktionschecklista. Manuell/importerad grönmarkering ersätter bara passkravet; admin och superadmin är fortsatt alltid gröna. Söndagar har ett gemensamt socialiseringspass 16–20 även vid öppet hus. Framtida oförändrade standardpass slås samman med bibehållna deltagare; historik och anpassade pass bevaras. Dörrkod och tre statistikfält visas i fyra lika stora rutor på stor skärm, med dörrkoden först.

Katthem kopplas via profilfältet Katthem: Huskvarna använder katthemmets gemensamma adress och dörrkod. Äldre tomma profiler använder befintligt katthem; en okänd ort visar ingen adress eller kod. Samma adressval används i personens kalenderexport och prenumeration. Admin redigerar fortsatt Huskvarna-katthemmets gemensamma adress och kod.


## Flera katthem (0.6.003)

Starta med npm start (portal.mjs), även i produktion. Docker och Windows-startfilen använder portalen. server.mjs är en intern server per katthem och får inte användas som publik produktionsstart. Portalen binder den publika porten och startar en intern server på loopback per registrerat katthem, med en hemlig intern åtkomstnyckel. Alla API-anrop auktoriseras i portalen innan de skickas till valt hem. Det är separata SQLite-databaser, e-postinställningar, CSV-jobb, kalenderprenumerationer, schema, profiler och nyheter.

Befintlig data ligger kvar orörd i det ursprungliga hemmet Huskvarna. Katthemstillhörighet bestäms av kontots ordinarie hem och explicita tilldelningar, aldrig av fritext eller matchande e-post. Superadmin i det ursprungliga hemmet har tillgång till alla hem. Under Systeminställningar → Hantera katthem och åtkomst kan superadmin skapa hem och tilldela extra åtkomst som admin, samordnare eller volontär. Under Tilldelad extra åtkomst kan superadmin återkalla åtkomsten för rätt person och katthem även om det ordinarie kontot är inaktivt. Bekräftelse eller felmeddelande visas intill knappen. Nya hem får inga exempelkonton, ingen förifylld kod och ingen kopia av Huskvarnas adress eller e-postinställningar. Välj det nya hemmet och fyll i uppgifterna där. Systemets superadmin skapas bara i det ursprungliga hemmet.

Inloggningen väljer det ordinarie hemmet. Tilldelad styrelse/admin använder sitt ordinarie lösenord och kan växla mellan tilldelade hem. För ett annat hem skapas en separat åtkomstidentitet med lokal bokningshistorik. Gemensamma profilfält hämtas från ordinarie kontots profil. Den kan inte användas för separat inloggning; åtkomsten kontrolleras mot ursprungskontot och tilldelningarna vid varje anrop. Ändringar i en annan persons uppdrag i ett hem ger inte åtkomst till fler hem. Återkallad åtkomst spärrar även den tilldelade identitetens kalenderprenumeration, medan historik behålls. Avstängning av ursprungskontot stoppar åtkomst till alla dess hem.

I volontärlistan och i den öppnade profilen visar Kopplade katthem vilka andra hem som har en tilldelning, ett ordinarie konto eller en historikkoppling. Du kan söka på katthemmets namn i listan. Återkallad åtkomst och tidigare flyttar kan lämna kvar länkar som fortfarande spärrar direkt radering. Tilldelningar hanteras via Hantera katthem och åtkomst. Engagemang och status används för kopplade konton.

**Gemensam volontärlista** under Volontärer visas för admin och superadmin som administrerar minst två hem. Sök på namn och visa alla tillgängliga hem eller ett valt hem. En uttryckligen kopplad person visas på en rad med roll och status per hem. Profillänken öppnar valt hems profil. Separata konton med samma namn eller e-post sammanförs inte. Samordnare med tillgång till flera hem använder det gemensamma urvalet under Bemanning.

I volontärlistan hoppar du mellan namnsektionerna med bokstavsgenvägarna. Välj **Till bokstäverna** vid en sektionsrubrik för att gå tillbaka till genvägarna.

Superadmin kan välja **Gallra direkt** under **Engagemang och status** i en avslutad profil. Bekräfta med personens e-postadress. Åtgärden använder samma gallring som den schemalagda körningen och gäller det valda katthemmet, även när profilen har en historikkoppling. Bokningar som pågår eller ligger framåt i tiden, administratörsuppdrag och gallringsundantag spärrar åtgärden. Kontouppgifter som krävs för åtkomst i ett annat katthem kan behöva sparas.

Fullständig backup: stoppa portalen och kopiera hela DATA_DIR, inklusive shelters.sqlite, katthem.sqlite, shelters/ och varje hems e-postfiler/nycklar. En CSV-export gäller bara valt hem och innehåller inte central behörighetskonfiguration. Kör en portal per datamapp, inte flera repliker. Vid första uppgraderingen behöver tidigare inloggade logga in på nytt. Inga ytterligare katthem eller personliga tilldelningar skapas utan att superadmin gör det i gränssnittet.


## Flytta volontärer och gemensamma nyheter (0.6.004)

Superadmin: Systeminställningar → Hantera katthem och åtkomst → Flytta volontär. Välj ordinarie konto och nytt katthem och förhandsgranska. Alla kommande aktiva bokningar i det gamla hemmet och andra hem vars extra åtkomst avslutas måste avbokas av volontären först. Pågående pass blockerar också flytt. Flytten avbokar inga pass automatiskt och kopierar inga bokningar till det nya schemat.

Kontaktprofil och lösenord följer med. Antalet genomförda pass från tidigare hem sparas som carried_shifts i kontot; tidigare bokningsposter ligger kvar för historik. Central volunteer_lineage gör att samma pass inte räknas dubbelt vid återflytt. Checklistan nollställs i det nya hemmet och tidigare grönmarkering gäller först efter att den genomförts igen. Admin-, styrelseuppdrag och lokala ansvarsområden följer inte med automatiskt. Superadmin flyttas inte. Det gamla kontot avslutas och inloggningar, privata kalenderlänkar och extra tilldelningar återkallas. Personen väljer nytt katthem vid nästa inloggning och skapar kalenderprenumerationen där.

Flytten sker i en SQLite-transaktion över katthemsregistret och berörda databaser. Standardläget DELETE för journalerna krävs för atomisk återställning vid avbrott; byt inte dessa databaser till WAL. Identiteter/profiler återanvänds bara när en tidigare flytt eller uttrycklig åtkomstkoppling bevisar att det är samma person. Orelaterad e-postkonflikt blockerar flytten. Förhandsgranskning måste göras om när uppgifter ändras. Fullständig backup behöver hela DATA_DIR, inklusive centrala registertabellerna och alla katthemsdatabaser.

Gemensamma nyheter ligger i katthemsregistret. Superadmin väljer Alla katthem (även framtida) eller en lista över Valda katthem. Sluttid är obligatorisk vid publicering. Berörda hem visar nyheten både över kalendern och på anslagstavlan. En personlig döljning påverkar bara startsidan; anslagstavlan behåller nyheten till sluttiden. Bara superadmin kan redigera, avpublicera eller radera gemensamma nyheter. Lokala admins fortsätter hantera lokala nyheter. Den automatiska CSV-exporten gäller ett enskilt hem och ersätter inte backup av de centrala nyhets- och åtkomstregistren.

Admin kan även använda Volontärer → Flytta volontär. Både ursprungshem och målhem måste ha adminbehörighet vid såväl förhandsgranskning som bekräftelse. Åtkomst som volontär räcker inte. Listan omfattar bara ordinarie volontärkonton i dessa hem. Admin kan inte flytta administratörs- eller superadminkonton, ändra tilldelningar eller påverka kopplingar till andra hem utanför sitt administrativa område; då behövs superadmin. Bokningskontroll, historik och ny checklista fungerar som vid superadmins flytt.

Tilldelad åtkomst materialiserar personen och profilen direkt i målhemmet. Sedan 0.6.064 är namn, e-post, telefon, Messenger, födelsedatum, djurvårdsutbildning, volontärspåse, styrelseroll, uppdrag och kontaktansvar gemensamma från ordinarie konto. Äldre lokala avvikelser i dessa fält ersätts vid synkronisering; lokala anteckningar, status, behörighet och introduktion bevaras. Konton med samma e-post slås inte ihop automatiskt.


## Renodlad volontärmodul (0.6.006)

Volontärprofilen innehåller inte medlemsmarkering, medlemsnummer, medlemsdatum eller hemadress. Fälten tas bort från aktiva SQLite-databaser vid uppgradering, med bevarade profil-id, kontokopplingar och bokningshistorik. Migreringen använder secure_delete och VACUUM och är idempotent. Gamla klienters inmatning i dessa fält ignoreras; inget av dem sparas eller skickas med i API-svar, CSV-export eller flytt.

Volontärernas kontaktuppgifter, katthem, uppdrag, utbildning, status, arbetsrelaterade anteckningar, frivilligt födelsedatum för födelsedagshälsningar, introduktion och passantal behålls. Namnet member_profiles och äldre API-namn är interna kompatibilitetsnamn för volontärprofiler och innebär inte att ett medlemsregister är aktivt.

Medlemsregister är en möjlig framtida, separat och valbar modul med egna behörigheter, ändamål och gallringsregler; den ingår inte i denna version. Inget medlemsarkiv eller nya medlemskopior skapas i migreringen. Befintliga exporter, e-postbilagor och äldre säkerhetskopior utanför aktiva databaser raderas inte av appuppgraderingen och behöver hanteras enligt föreningens beslutade gallringsrutiner.

## Engagemang, introduktion och självservice (0.6.007)

Mitt konto innehåller Min profil med egna grunduppgifter (namn, inloggningsadress, telefon, Messenger och frivilligt födelsedatum). Vid tilldelad åtkomst ändras namn och inloggningsadress i ordinarie hem, övriga kontaktfält i valt hem. API:t använder en uttrycklig tillåtelselista och revisionskontroll. Utbildning, uppdrag, behörighet, åtkomst och grönmarkering förblir administrativa uppgifter med befintligt kontoskydd.

Engagemang är separat från inloggningsspärr. Aktiv, pausad, inaktiv och avslutad hanteras under Mitt konto respektive Volontärer → Engagemang, introduktion och gallring. Egen paus/avslut kan avse ett hem eller hela föreningen. Paus kräver framtida uppföljningsdatum; avslut kräver att aktiva framtida/pågående bokningar hanterats. Ändring över högst tio berörda hem sker i en gemensam SQLite-transaktion; större organisationer ändrar ett hem i taget. 60 dagars frånvaro är bara en kontaktindikator och ändrar ingen status.

Efter uttryckligt avslut planeras gallring tre kalendermånader senare (månadsslut klampas). Adminvarning visas efter två månader plus fjorton dagar. Ett dokumenterat annat ändamål med framtida prövningsdatum kan pausa gallringen; administrativa uppdrag måste hanteras separat innan kontot gallras. Gallringsjobbet körs varje minut i portalprocessen och tar ikapp när servern är igång. Det raderar kontaktprofil, identifierbara bokningar, checklistor, sessions-/återställningsuppgifter, privata kalenderlänkar och relaterade personliga markeringar. Anonyma per-pass bemanningstal behålls. Ett kvarvarande konto som behövs i ett annat hem behåller sin gemensamma inloggning, men profilen i det avslutade hemmet återbildas inte. Efter sista gallrade engagemanget anonymiseras även inloggningsankaret och centrala kontaktkopior tas bort. En icke inloggningsbar anonym användarrad hindrar att gamla id återanvänds. Återkomst efter gallring skapar en ny profil med ny introduktion; återkomst före gallring nollställer också introduktionen.

Praktisk information innehåller versionshanterade lokala rutiner med bekräftad version och tidpunkt. Nya volontärer behöver checklista, praktisk introduktion, aktuell rutinbekräftelse och administrativt godkännande för självständig bokning. Admin kan boka introduktionspass med en rutinerad volontär att fråga åt aktiva volontärer. Befintliga konton behåller introduktionsbehörighet vid migrationen; nypublicerade rutiner behöver ändå bekräftas. Grönmarkering är ett separat erfarenhetsmått. Flytt nollställer lokal introduktion, och återflytt till en redan gallrad profil återanvänder inte den gallrade posten.

CSV-underlaget kompletteras med engagemang, rutinversioner och anonyma bemanningstal där dessa tabeller finns. Det är fortfarande en manuell återuppbyggnadsgrund, inte en automatisk databasåterställning. Externa CSV-filer och äldre säkerhetskopior gallras inte av serverjobbet. Fristen är föreningens valda policy; rättighetsbegäranden och övriga GDPR-frågor kräver egna rutiner. Supabase införs inte i denna ändring.

## Grafisk profil, volontärspåse och lösenordsbyte (0.6.010)

Systeminställningar → Grafisk profil låter admin/superadmin välja huvudfärg, sidbakgrund, text- och accentfärg samt en PNG/JPEG/WebP-logotyp på högst 200 kB. Inställningarna sparas per katthem i branding och visas även före inloggning för valt hem. Grafiken är offentlig; inga privata uppgifter ingår i den publika konfigurationen. Logotyper lagras som validerade bilddata, inte externa URL:er eller SVG. Revision skyddar samtidiga ändringar, och kontrast mellan text och sidbakgrund måste vara minst 4,5:1. Förhandsgranskning återställs vid avbrytande; standardutseende och tom logotyp kan sparas.

Volontärprofilen har en administrativ kryssruta Har fått volontärspåse. Den visas på privata volontärkort och i profilen. Befintliga profiler får false utan att andra uppgifter ändras. Volontärens egen profil-API tillåter inte att fältet ändras. Markeringen följer inte med vid flytt till ett nytt hem. CSV-underlaget innehåller påsmarkeringen och grafiska inställningar när tabeller/fält finns.

Vid denna uppgradering införs must_change_password med standardvärde 1. Befintliga lösenord/hashvärden behålls. Konton vars e-post inte slutar på .local behöver välja ett annat lösenord vid nästa användning; andra API-anrop blockeras tills bytet är klart. Flaggan nollställs vid eget verifierat byte eller återställning via e-post. Nytt startlösenord eller administrativ återställning kräver eget byte igen. Migrationen kör inte om kravet vid varje start. .local är ett uttryckligt undantag, inte en metod för riktiga användarkonton.

Formuläret för nya konton föreslår unika tillfälliga lösenord med webbläsarens kryptografiska slumptalsgenerator. Inget gemensamt standardlösenord införs. CSV-import skapar ett unikt slumpat tillfälligt lösenord på servern när kolumnen lösenord saknas eller fältet är tomt. Äldre filer med uttryckliga startlösenord på 10–200 tecken fungerar fortfarande. Inga lösenord skickas automatiskt via e-post. Tidsbegränsad lösenordsbytesvy exponerar inga scheman, nyheter eller andra profiler. Gatewayn kontrollerar originalkontots krav även vid tilldelad åtkomst till andra katthem; interna skuggkonton kan inte användas för att kringgå det. Vid flytt följer lösenordsbyteskravet med kontot.

Manuell testning: kontrollera nytt färgval, logotyp och standardåterställning i ett hem, växla till ett annat, kontrollera påsmarkering och prova ett icke-.local-konto med krav på byte. Publicering till GitHub görs separat på begäran.

## Lösenordsåterställning för flera katthem

Nya återställningslänkar innehåller katthemmets identifierare i parametern `shelter`. Länken väljer rätt katthem även i en ny webbläsare, och sparandet använder samma katthem även om väljaren ändras medan formuläret är öppet. Token ligger fortsatt i URL-fragmentet och tas bort ur adressfältet när formuläret öppnas. Äldre länkar utan katthem använder det aktuella valet; begär en ny länk om återställningen inte fungerar.

## Version 0.6.012 – schema, introduktion och mobilvy

På mobil visar Veckoschema en dag i taget med datumknappar och valet Visa hela veckan. Filtren gäller båda vyerna. Introduktionsöversikten i schemat och Praktisk information visar klara steg och leder till checklistan, rutinerna eller kontaktpersonerna. Admin registrerar fortsatt praktisk introduktion och godkännande.

Automatiska uppdateringar körs bara i Veckoschema och Mina bokningar. De bevarar fokus och rullningsläge, väntar vid formulärfält eller öppna dialoger och kastar svar om användaren hunnit byta vy, vecka eller katthem. Schemarenderingen har flyttats till public/schedule-view.js, som laddas före app.js. Manualen under Praktisk information beskriver de nya flödena och lösenordsåterställningen för flera katthem.

### Begränsade schemauppdateringar

Bakgrundsuppdateringen använder GET /api/schedule?start=ÅÅÅÅ-MM-DD&end=ÅÅÅÅ-MM-DD. Intervallet valideras och får vara högst 31 dagar. Svaret innehåller intervallets pass och användarens egna bokade pass även utanför intervallet; administratörer får deltagaruppgifter endast för dessa pass. Övriga volontärers privata profiler skickas inte i detta svar. Fullständig hämtning används fortsatt vid inloggning, veckobyten och bokningsändringar. Frågor och renderingen för schemat har separerats i schedule-data.mjs respektive public/schedule-view.js. Databasen får index för datum och passbokningar.

## Uppdateringsnyheter vid publicering

Vid varje uppdatering som pushas ska en kort svensk nyhet med versionsnummer och användarsammanfattning publiceras via den befintliga gemensamma nyhetsfunktionen för alla katthem. Sluttiden är exakt 72 timmar efter den lyckade pushen. Omstart eller senare driftsättning ska inte förlänga tiden. Nyheten finns på Anslagstavlan fram till sluttiden; startsidans nyhet kan döljas personligen enligt befintligt beteende.

Rutinen dokumenteras i AGENTS.md. Det är en publiceringsrutin, ingen installerad automatisk integration med GitHub. Publicering kräver åtkomst till den driftsatta portalen; lokala nyheter synkas inte till servern via Git. Utkast för den väntande uppdateringen finns i docs/uppdateringsnyhet-0.6.012.md. Faktisk pushtid och sluttid fastställs först när pushen har lyckats.

## Version 0.6.013 – inställbar bokningsrekommendation

Standardvärdet är nu fem deltagare. Admin och superadmin ändrar rekommendationen under Bemanning → Bokningsrekommendation, mellan 2 och 100 personer. Värdet sparas separat för varje katthem och gäller alla pass och händelser. Inställningen gäller direkt utan omstart. Befintliga bokningar behålls och minimibemanningen är fortsatt två.

Servern kontrollerar det aktuella värdet i bokningstransaktionen, även när flera bokar samtidigt. En extra bekräftelse krävs när rekommendationen uppnåtts, också när admin bokar åt andra och för återkommande bokningar. Ändrad rekommendation gör en tidigare förhandsgranskning av en återkommande serie inaktuell. Samtidiga inställningsändringar skyddas med revisionsnummer. Äldre avsnitt om sju deltagare beskriver tidigare versioner; denna inställning gäller nu.

## Version 0.6.014 – infällda administrationsdelar

Bokningsrekommendation är nu hopfällbar som övriga administrationsdelar. Alla delar, inklusive födelsedagar och styrelselistan, är stängda från början och vid byte av sida. Klicka på rubriken för att öppna en del. Öppna delar behålls vid omritning och sparning på samma sida.

### Navigation mellan startsida och schema (0.6.014)

Veckoschema i menyn öppnar schemavyn och rullar direkt till Veckans pass, med fokus på rubriken. Senast valda vecka och filter behålls. Loggan uppe till vänster är en tangentbordstillgänglig knapp till startsidans början; den återställer aktuell vecka, alla pass och mobil dagvy. Inloggning visar fortfarande startsidan från början.

## Version 0.6.015 – rollanpassad volontärmanual

Volontärmanualen visar inte inställning av bokningsrekommendation, grafisk profil, logotyp eller registrering av volontärspåse. Gemensamma avsnitt om lösenord, engagemang, nyheter, schema och grönmarkering har volontäranpassade instruktioner. Administrativa arbetssteg och driftinformation finns kvar för admin och superadmin. Användarmanualerna beskriver att uppdateringen har publicerats, utan att nämna kodplattform eller push. Den interna publiceringsrutinen och nyheternas faktiska tidsgräns är oförändrade.

## Version 0.6.016 – tre introduktionspass och gemensam godkännandenotis

Nya volontärer får boka upp till tre introduktionspass själva efter aktuell rutinbekräftelse. Hela checklistan krävs fortsatt för slutligt godkännande. Kvoten räknar samtliga ej inställda bokningar sedan introduktionen började, både genomförda och kommande, även pass bokade av admin. Avbokning eller inställning frigör plats. Vid återkomst eller ny lokal introduktion räknas äldre pass inte in.

När hela checklistan är klar visas en gemensam notis med personens namn på startsidan och under Volontärer för alla admins i det aktuella katthemmet. Volontären ser sin status och återstående kvot på startsidan. Notiserna försvinner vid slutligt godkännande, som kan ges före tredje passet. Inga extra e-postmeddelanden skickas. Admin bekräftar fortsatt praktisk introduktion och godkännande. Godkännande kräver full checklista och aktuella rutiner.

Kvoten kontrolleras i bokningstransaktionen; återkommande bokningar godkänns bara om hela serien ryms. Admin kan boka ytterligare pass med en rutinerad volontär att fråga åt en aktiv volontär. Befintliga fullt godkända volontärer behåller behörigheten. Minimibemanning och bokningsrekommendation ändras inte. Introduktionspassen ska genomföras med en erfaren volontär; föreningen har inga särskilda handledare. Detta avsnitt ersätter äldre beskrivningar av spärrad självständig bokning före introduktion.

## Version 0.6.017 – byt namn på katthem

Superadmin kan byta namn under Systeminställningar → Hantera katthem och åtkomst → Öppna katthem och åtkomst → Byt namn på katthem. Ändra namnet och välj Spara namn. Namnet ska innehålla 1–100 tecken och får inte redan användas av ett annat katthem.

Katthemmets interna identifierare och databas är oförändrade. Konton, bokningar, adress, dörrkod och åtkomst behålls. Namnet hämtas från det beständiga katthemsregistret vid inloggning och i portalen. Även profilvisning och nya profilsparningar använder aktuellt namn utan omstart. Samtidiga namnändringar skyddas mot överskrivning. Uppdatera sidan på andra redan öppna enheter för att se nytt namn direkt.

## Version 0.6.018 – bokningshjälp, säkerhetskopior och ändringshistorik

Schemat visar orsaken till bokningsstopp och leder till rutinbekräftelse, checklistan, kontaktpersonerna eller Mitt konto. Om servern stoppar en bokning efter att läget ändrats visas hjälpen i bokningsdialogen.

Systeminställningar → Ändringshistorik visar tidpunkt och ansvarig administratör för viktiga ändringar i det valda katthemmet. De senaste 100 händelserna visas, med 90 dagars lagring. Introduktionsgodkännande, bokningsrekommendation, passändringar, inställda pass, rutinpublicering och katthemsnamn registreras. Bara lyckade åtgärder loggas. Inga lösenord eller fritextanteckningar skrivs till historiken. Namn hämtas från aktuellt konto, så raderade personers namn återinförs inte från loggen.

### Säkerhetskopiering

Portalen skapar dagliga säkerhetskopior efter start och vid underhållskontrollen. Standardmappen är DATA_DIR/backups och de sju senaste kopiorna behålls. BACKUP_ENABLED=0 stänger av automatiken; BACKUP_DIR kan ange en annan skyddad lagringsplats. I Docker behövs en separat beständig montering om BACKUP_DIR pekar utanför /app/data. Kopior på samma server skyddar inte mot förlust av servern; kopiera därför också till separat skyddad lagring.

Före kopieringen spärras nya vanliga portalanrop kortvarigt och pågående anrop får avslutas. Flyttar mellan katthem och andra portalanrop kan inte ändra registret mitt i kopieringen. SQLite kopieras med VACUUM INTO, inte vanlig filkopiering av öppna databaser. Alla katthemsdatabaser, registret, e-postinställningar och nyckelfiler ingår. Kopior och nycklar innehåller känsliga uppgifter; mappar skapas med 0700 och filer med 0600 där filsystemet stöder det.

Varje kopia har kontrollsummor och återläses i en isolerad tillfällig mapp. SQLite integrity_check och foreign_key_check körs och det kontrolleras att alla registrerade katthem har en databas. Denna kontroll prövar filernas återläsbarhet och databasstruktur; den startar inte appen eller skickar påminnelser från kopian. Superadmin ser status och kan skapa eller verifiera kopior via Systeminställningar → Säkerhetskopiering. Den äldre rådet att stoppa appen före egen filkopiering gäller fortfarande.

Manuell kontroll: npm run verify-backup -- /sökväg/till/kopia. Återläsning till en ny tom mapp: npm run restore-backup -- /sökväg/till/kopia /ny/tom/datamapp. Kommandot vägrar skriva över en icke-tom mapp. Stoppa driftappen innan den byts till återställd data. För en fullständig driftövning startas en separat isolerad instans med utskick avstängda; det görs inte automatiskt av kontrollkommandot.

## Version 0.6.019 – ladda ner säkerhetskopior och händelser på Anslagstavlan

Systemets superadmin kan välja Ladda ner ZIP vid en kopia under Systeminställningar → Säkerhetskopiering efter Hämta status. Hela kopian ingår: manifest.json, databaser, inställningar och nyckelfiler. Den valda kopian fryses till en skyddad tillfällig mapp och verifieras före ZIP-skapandet. Arkivet strömmas som en inloggningsskyddad nedladdning utan webbläsarcache; tillfälliga filer städas även om överföringen avbryts. Administratörer och volontärer får inte ladda ner systemets säkerhetskopior.

Packa upp ZIP-filen före npm run verify-backup eller restore-backup. Förvara den skyddat på separat lagring; den innehåller känsliga kontouppgifter och nycklar. ZIP-filen är inte lösenordskrypterad. Nedladdningen registreras i ändringshistoriken. Ett versionslåst ZIP-bibliotek används för strömmande komprimering; testerna läser filen med ett separat ZIP-bibliotek.

Händelseöversikten har flyttats från Administration till Anslagstavla och visar kommande händelser och öppet hus. Volontärer kan öppna information och boka. Admin skapar händelser, visar deltagare, ändrar tider och ställer in under Aktiviteter och intresse. Kalendern finns kvar och hanterar samma pass. Återkommande ordinarie extra pass skapas fortsatt under Bemanning → Skapa och planera pass. Äldre avsnitt om Händelser under Administration avser tidigare versioner.

## Version 0.6.020 – förberedd tillvalsmodul för närvarobekräftelse

Närvarobekräftelse är en separat modul i presence.mjs och public/presence.js, avstängd från början i varje katthem. Systemets superadmin kan senare aktivera den under Systeminställningar → Moduler – närvarobekräftelse. När modulen är avstängd visas ingen volontärmeny, inga bekräftelser kan lämnas och QR-funktionen är spärrad på servern. Alla vanliga bokningar fungerar oberoende av modulen.

Modulen visar enbart dagens positiva bekräftelser från frivilliga. En egen bokning för idag kan kopplas till en bekräftelse, eller personen kan ange en spontan insats utan att skapa någon bokning. Inga ankomstklockslag, sluttider, arbetstimmar, positioner, frånvarorader eller individuella historikvyer lagras. Saknad bekräftelse räknas inte som frånvaro. Bekräftelser påverkar inte genomförda pass, grönmarkering, introduktion eller bokningsrätt. Dagens namn visas för inloggade i samma katthem; detta framgår innan personen bekräftar.

Bekräftelser rensas vid dagsbyte (svensk tid) och avstängning. Egna felaktiga bekräftelser kan ångras. Inaktiverade eller avslutade engagemang rensas automatiskt från modulen. Bekräftelser stryks ur databasernas säkerhetskopior före kontrollsummor och arkivering, så funktionen skapar ingen närvarohistorik genom backuper. Modulinställningen ingår i säkerhetskopian. Endast aktivering och avstängning loggas i administratörshistoriken, aldrig personers bekräftelser.

Aktiverad modul kan generera en QR-skylt. Koden innehåller bara en länk till rätt katthem och kräver inloggning och uttrycklig bekräftelse. Ingen person identifieras genom själva koden och fysisk plats kontrolleras inte. Publicerad portaladress ska användas vid utskrift. Tekniskt kontrakt och utbyggnadspunkter finns i docs/narvaromodul.md.

## Version 0.6.021 – korrekt e-post för tilldelade volontärprofiler

När ett ordinarie konto får åtkomst till ett annat katthem och e-postadressen redan används lokalt skapas ett separat skuggkonto med en intern reservadress. Profil-, konto- och deltagarsvar visar nu den verkliga e-postadressen från källkontot. Kontona slås inte ihop och behörigheter, bokningar och lokala profiluppgifter behålls.

En oförändrad synlig e-postadress översätts tillbaka till den interna adressen när en lokal profil sparas. Ett försök att ändra denna inloggningsadress i målkatthemmet avvisas med hänvisning till det ordinarie katthemmet. Databasen behöver ingen manuell ändring för befintliga reservadresser. Rättningen gäller portalens JSON-visning; interna export- och utskicksvägar har inte ändrats i denna version.

## Version 0.6.022 – separat visningsskärm för schemat

Systeminställningar → Visningsskärm för schemat → Hantera visningslänk skapar en läslänk för valt katthem. En admin i samma katthem kan rotera eller återkalla den. Inga vanliga konton eller administratörssessioner behövs på skärmen. Använd en separat webbläsarprofil utan portalinloggning och spara hela länken som bokmärke. Visningen på /visning använder separata filer och visar sju dagar totalt: idag och sex dagar framåt. Veckonummer och en tydlig avdelare markerar övergången till en ny vecka, även vid årsskifte. Helskärmsknappen aktiveras lokalt på skärmen.

Namngivning är avstängd från början: passnamn, tider, inställda pass och antal bokade visas. Admin kan uttryckligen välja deltagarnamn. E-post, telefon, dörrkod, profiluppgifter, extra information och interna anteckningar lämnar aldrig denna vy. Namn från inställda pass visas inte. Ingen närvaroregistrering eller uppgift om arbetad tid ingår.

Nyckeln är slumpad (256 bitar), sparas som SHA-256-hash i registret och är bunden till ett katthem. Länken bär nyckeln i fragmentet, som inte skickas i URL till servern. Klienten skickar den i X-Display-Key enbart till GET /api/display med credentials:omit. Nyckeln ger ingen normal session, ingen åtkomst till övriga API:er och inga skrivrättigheter. POST /api/portal/display skapar en ny nyckel med show_names och revisionsnummer; DELETE återkallar med revisionsnummer. GET där visar bara status, aldrig nyckeln. Rotation och återkallande loggas utan nyckelvärde.

Sidan använder no-store, no-referrer, noindex och en separat CSP. Länken är en åtkomstnyckel: den fungerar även utanför lokalen om den delas. Ingen platskontroll ingår. Schemat hämtas var 30:e sekund, med tolv sekunders timeout. Återkallad länk tömmer bilden vid nästa hämtning. Nätverksfel visar tydlig varning och senast hämtade schema i högst cirka två minuter före tömning, därefter fortsatta återförsök. API:et tillåter inga egna datumintervall och lämnar inga interna id:n. Tabellerna i display.mjs separerar visningsbehörighet från vanlig inloggning.

### Frivillig närvarobekräftelse från visningsskärmen

När närvaromodulen är aktiverad i det valda katthemmet får skärmen en QR-kod med texten Jag är här och hjälper till. Koden går till den vanliga inloggningen och därefter närvarosidan för just katthemmet. Den innehåller varken visningsnyckel eller personuppgifter. Volontären bekräftar på egen mobil. Skärmens rättigheter är fortsatt begränsade till läsning.

Visningssvaret innehåller endast QR-bild och mobilens länk, aldrig en lista över bekräftelser eller annan närvarodata. Avstängd närvaromodul döljer rutan vid nästa skärmuppdatering. Återkallad visningslänk eller inaktuellt schema döljer också QR-rutan. På närvarosidan gäller fortsatt frivillighet, ingen tidsmätning eller frånvaroregistrering och ingen påverkan på bokningsrätt eller statistik.

### Förnamn på visningsskärmen

När namnvisning är vald skickar visnings-API:et förnamn. Från version 0.6.023 läggs vid behov minsta särskiljande prefix från efternamnet till för lika förnamn. Bindestreck i förnamn bevaras. Personer med samma förnamn visas var för sig och bokningar eller konton slås inte ihop. Namn som består av flera ord behöver därför kontrolleras i profilen om annat tilltalsnamn önskas. QR-bekräftelsen kräver fortsatt personlig inloggning. Från version 0.6.023 kan admin separat tillåta dagens bokade pass på gemensam skärm.

## Version 0.6.023 – dagens bokade volontärer på gemensam skärm

Admin kan under Visningsskärm för schemat välja både namnvisning och Tillåt frivillig bekräftelse för dagens bokade volontärer. Valet skapar en ny länk och ändrar inte rättigheterna på äldre läslänkar. Standardvärdet är avstängt. Närvaromodulen måste också vara aktiverad för katthemmet. Bara då har länken en begränsad skrivmöjlighet för positiva dagsbekräftelser. Vanlig bokning, avbokning, profiländring och administration förblir spärrade.

På dagens datum öppnas Jag är här. På ett pass markeras ett eller flera närvarande namn och Bekräfta valda personer väljs. Alla val börjar okryssade. Bara bokningar på dagens datum, i samma katthem, på ej inställda pass, för aktiva konton med aktivt engagemang, går att välja. Andra dagar har avstängd knapp. Valet innehåller passnamn och tid för personer med flera pass. Spontana insatser går via QR-koden och personlig inloggning. Saknad bekräftelse räknas fortsatt inte som frånvaro. Bekräftelsen påverkar inte passantal, grönmarkering, introduktion eller bokningsrätt.

Namn på schemat och i listan använder förnamn och minsta antal bokstäver från efternamnet som skiljer lika förnamn. Bindestreck bevaras. Identiska namn går inte att välja från skärmen utan hänvisas till QR-inloggningen. Systemet slår inte ihop personer eller bokningar. En gemensam skärm identifierar inte vem som klickar. Länken fungerar även utanför lokalen om någon delar den.

GET /api/display skickar begränsade val utan konto- eller boknings-id:n. Varje val är en HMAC med serverhemlighet, katthem, aktuell visningsnyckel, svenskt datum och bokning. POST /api/display/confirm tar endast choice och visningsnyckeln. Servern kontrollerar aktuella rättigheter, modulstatus, bokning och datum igen. Avbokade eller inställda pass, avstängda konton, gårdagens val och gamla eller återkallade länkar kan inte användas. Den privata worker-rutten blockeras på portalens offentliga gränssnitt. Förfrågningar begränsas till 120 bekräftelseförsök per minut och katthem. Dubbeltryck är idempotenta genom närvaromodulens unika index.

Skärmen visar inte vilka som bekräftat eller saknar bekräftelse. Efter lyckat val visas bara ett kort generellt tack. Bekräftelser lagras utan klockslag i den befintliga dagsmodulen, rensas vid dagsbyte/avstängning och tas bort ur säkerhetskopior. Namnval och bekräftelser hamnar inte i adminloggen. Egna felaktiga bekräftelser kan ångras via personlig inloggning på mobilen. Detta avsnitt utökar beskrivningen av den tidigare helt skrivskyddade visningslänken: läsläget finns kvar som standard.

Kortvariga SQLite-lås mellan portal och katthemsprocess väntas nu ut i upp till fem sekunder även i katthemsprocessen, i stället för att omedelbart ge HTTP 500. Detta skyddar samtidiga schemaläsningar och bokningsförsök när en annan anslutning skriver. Ett integrationstest håller ett skrivlås och verifierar att läsningen lyckas när låset släpps.

## Version 0.6.024 – närvaro per pass och samlad volontärprofil

Jag är här ligger nu på varje pass i skärmschemat. Bara dagens aktiva pass har en fungerande knapp. Dialogen visar det valda passet och bara dess bokade, aktiva volontärer. Andra dagar har avstängd knapp och inställda pass har ingen knapp. Signerade passnycklar kopplar varje dialog till rätt tillfälle utan att exponera interna id:n. Namn som inte går att skilja åt och spontana insatser hänvisas fortsatt till QR-inloggningen. Dialogen bevaras vid oförändrade bakgrundshämtningar och stängs om dess val blir inaktuella.

Den privata volontärprofilen visar Senast på plats: bara datumet för senaste frivilliga bekräftelsen från mobil eller gemensam skärm. Det är en uppgift om bekräftelse, ingen verifiering av fysisk plats eller vem som klickade. Tomt fält betyder ingen sparad uppgift, inte frånvaro. Dagens närvarolista rensas som tidigare. Tabellen presence_last har högst en rad per konto, utan klockslag och tidigare datum. Den skrivs över vid nästa bekräftelse och används aldrig för bokningsrätt, passantal, grönmarkering eller uppföljningsvarningar. Gamla bokningar fyller inte datumet. Endast en kvarvarande faktisk närvarobekräftelse kan fylla uppgiften vid uppgradering.

Vid personlig ångring av dagens sista bekräftelse tas det senaste datumet bort om det gäller idag. Äldre datum går inte att återställa eftersom ingen historik sparas. Avstängd närvaromodul eller gallring rensar datumet. Vid paus behålls senaste datumet. Tabellen stryks ur säkerhetskopior tillsammans med dagens bekräftelser, så en återställning återför ingen närvarohistorik. Datumet finns bara i inloggade egna kontouppgifter och adminskyddade profiler, aldrig i skärmschemat eller namnväljaren.

I volontärslistan återstår endast Visa volontärprofil på personkorten. Lösenord, roll, grönmarkering och aktivering finns inne i profilen, med tidigare behörighetskontroller. Profiler som hanteras genom tilldelad åtkomst behåller sina spärrar för lokal kontoadministration.

Profilens Introduktion genomförd och godkänd följer den befintliga samlade introduktionsstatusen automatiskt. Full checklista räcker inte ensam för nya volontärer: praktisk introduktion och slutligt godkännande krävs fortsatt. Systemets superadmin kan via profilen klicka ur rutan för en volontär som behöver en ny avstämning. Servern sätter intro_review_required och stoppar nya egna bokningar, även om en ursprunglig introduktionskvot återstår. Befintliga bokningar och checklistans kryss behålls och admin kan boka handledda pass. Grönmarkering är fortsatt separat.

PATCH /api/engagements/:id/introduction-status kräver superadmin, ett volontärkonto, completed och aktuellt revisionsnummer. Samtidiga profiländringar skyddas mot överskrivning. Nytt godkännande kräver full checklista, aktuella rutiner och bekräftad praktisk introduktion. Ordinarie administratörsgranskning kan återgodkänna när dessa krav är uppfyllda. Händelsen registreras i adminloggen. En ny lokal introduktion vid återkomst eller flytt har fortsatt sin vanliga separata introduktionskvot.

### Introduktionschecklista (0.6.025)
Admin och superadmin kan under Praktisk information → Aktuella rutiner → Redigera introduktionschecklista ändra rubriker och texter och lägga till frågor/punkter och avsnitt för sitt katthem. Befintliga punkter har stabila ID:n och sparade kryss på kvarvarande punkter behålls. Punkter kan tas bort i redigeraren; borttagna punkter slutar räknas som krav för alla revisioner. Nya punkter börjar okryssade. Vid sparandet väljs om de gäller alla volontärer eller bara nya och pågående introduktioner. Redan praktiskt och slutligt godkända volontärer undantas i det senare fallet. Textändringar visas även för dem. Nya konton och omstartade introduktioner använder senaste checklistan. Samtidiga ändringar skyddas med revisionskontroll. Godkännanden/bokningar återkallas inte av mallredigering; berörda checklistors fullständighet och grönmarkering räknas om.

Att superadmin klickar ur ”Introduktion genomförd och godkänd” rensar **inte** checklistan: kryssen och bokningarna ligger kvar, men en ny avstämning krävs. Checklistans mall, versioner och individuella tilldelning lagras i katthemmets databas och följer med dess säkerhetskopia.

Standardvalet i redigeraren är alltid **nya och pågående introduktioner**, även om föregående ändring gällde alla. Redan godkända volontärer behöver därmed inte komplettera nya punkter om inte admin uttryckligen ändrar målgruppen.

Introduktionspåminnelsen döljs när `intro_ready` är sant. Den egna checklistan är fortsatt åtkomlig via Mitt konto eller Praktisk information. Återkallat godkännande visar påminnelsen igen med sparade kryss kvar. Fullständig checklista räcker inte för att återställa ett återkallat godkännande; admin/SA behöver godkänna igen. Även introduktionsraden under aktuella rutiner döljs efter godkännande. Rutinbekräftelsen hanteras fortfarande separat.

### Redigerbara städrutiner på passen (0.6.026)
Admin och superadmin kan välja **Redigera städrutiner** i ett pass, eller **Praktisk information → Aktuella rutiner → Redigera städrutiner på passen**. Ange gemensam daglig text och städning per veckodag. Texterna sparas i katthemmets egen databas (`shift_routines`) med revisionskontroll och visas på alla pass; befintliga texter används vid uppgradering. Varje text får innehålla högst 2000 tecken. Volontärer kan läsa men inte ändra dem. Ändringen loggas i adminloggen och följer med databasbackuper. Bokningar och introduktionsgodkännanden påverkas inte. Detta är separat från versionshanterade Aktuella rutiner och kräver ingen läsbekräftelse; uppdatera instruktionerna på plats separat. Enskilda pass har fortsatt sin egen beskrivning och Extra information.

### Tillfälliga passrutiner (0.6.027)
I städrutinernas redigerare väljer Admin/SA **Permanent** eller **Tillfällig**. Permanent ändrar ordinarie texter. Tillfällig sparar en separat uppsättning för ett datumintervall, inklusive start- och slutdagen, i katthemmets databas. Passets datum avgör vilka texter som visas, utan tidsstyrda jobb. Berörda pass märks ”Tillfälliga rutiner”. Utanför perioden återgår visningen automatiskt till de ordinarie texterna. Endast en tillfällig period kan finnas åt gången; en ny sparad period ersätter den föregående. Redigeraren visar den sparade perioden och låter admin ändra eller ta bort den. Permanent redigering bevarar en sparad tillfällig period. Bokningar, introduktion och läsbekräftelser påverkas inte. Revisionskontroll skyddar även ändring och borttagning av perioden.
## Version 0.6.019 – prioriterad och rollanpassad navigation

Menyn visar Veckoschema först, därefter Bemanning för admin/superadmin, sedan Mina bokningar, Praktisk information och Volontärer. Administration visas bara för administrativa roller. Anslagstavla och Mitt konto ligger efter arbetsfunktionerna. Endast tillgängliga funktioner visas; serverns behörigheter ändras inte.

Systeminställningar grupperar Katthem och säkerhet, E-post och moduler samt Utseende och trivsel. Passplanering ligger under Bemanning, volontärhantering under Volontärer och nyhetsadministration på Anslagstavla.

Praktisk information visar adress, introduktion, aktuella rutiner, kontaktpersoner och checklista före allmän träffinformation. På Mitt konto ligger engagemang och lösenordsbyte före profilredigering och passstatistik. Manualens befintliga rollfilter används även efter prioritetssortering, och ett inledande avsnitt beskriver navigationen. Administrativa funktioner presenteras inte som låsta alternativ för volontärer.

Standardnamnet vid logotypen är Volontärsportalen, även på inloggningssidan. Vald föreningslogotyp behålls och katthemmets namn visas fortsatt i katthemsväljaren.

### Mina bokningar och aktuella rutiner (0.6.019)
Mina bokningar samlar egna kommande bokningar från alla katthem som kontot har åtkomst till. En gemensam ICS-fil innehåller alla icke inställda kommande pass med respektive hems adress och separata händelse-ID:n. Veckokalendern och kalenderprenumerationen är fortsatt per valt katthem. Identiteter kopplas med portalens befintliga kontolänkar, aldrig enbart e-post.

Nya rutiner behöver läsas och bekräftas även inför redan bokade pass. En påminnelse ligger kvar tills aktuell version bekräftats; bokningarna avbokas inte. Gröna volontärer är rutinerade personer att fråga, inte formellt utsedda handledare. Volontärer behöver minst 10 genomförda pass och fullständig checklista för att bli gröna; import och manuell markering kringgår inte kravet. Admin och superadmin behåller grön rollmarkering.

Introduktionschecklistan innehåller även `profile-updated`: volontären öppnar Mitt konto, kontrollerar och uppdaterar sina profil- och kontaktuppgifter och bekräftar sedan punkten själv. Inga kontaktfält blir obligatoriska genom detta. Punkten ingår i den befintliga serverkontrollen av hela checklistan och undantas inte för importerade eller manuellt markerade volontärer. Tidigare genomförda checklistor behöver kompletteras med den nya punkten innan volontären kan vara grön igen.

Databasskrivningar i katthemmens server väntar upp till fem sekunder på ett tillfälligt SQLite-lås i stället för att omedelbart avbrytas. Bokningskvoten kontrolleras fortfarande i transaktionen. E-postinställningar ersätts atomiskt med unik temporär fil och begränsade återförsök vid tillfälliga Windows-lås; befintlig fil behålls vid misslyckat sparande.

### Katthemmets namn i inloggat läge (0.6.019)
Vid logotypen visas valt katthems namn när användaren är inloggad. Katthemmet visas som Huskvarna. Namnet uppdateras vid byte av katthem och visas även med standardlogotypen. Inloggningssidan behåller Volontärsportalen.

## Version 0.6.028 – myndig medbokad, navigation och praktisk information
Volontärer som är under 18 på **passets datum** kan bara bokas om en aktiv person med aktivt engagemang och registrerat födelsedatum eller bekräftelse på att personen är myndig, som då är minst 18, redan är bokad på **samma pass**. Regeln gäller även adminbokning och varje nytt tillfälle i återkommande bokningar. Saknat födelsedatum tillåter egen bokning. Utan datum krävs en administratörs bekräftelse på att personen är myndig för att räknas som myndigt sällskap. Födelsedatum får framöver läggas till/rättas av admin/SA i volontärprofilen; självbetjäningsvägen avvisar ändringar. Det hindrar att en känd minderårig kringgår spärren genom att ta bort eller ändra sitt datum.

Kontroll vid enskild bokning, återkommande bokning och avbokning sker inom skrivtransaktionen. Sista myndiga personen kan inte avbokas medan minderåriga finns kvar på ett framtida aktivt pass; boka ersättare, boka om minderåriga eller ställ in hela passet först. Ändrat datum/återaktivering av ett pass kontrolleras också. Befintliga brister, och sådana som uppstår efter administrativa profil- eller engagemangsändringar, visas för admins under Planering och säkerhet. Inga gamla bokningar tas bort automatiskt. Detta kontrollerar bokningar och registrerade födelsedatum, inte faktisk närvaro eller identitet. Ålder räknas inte ut från namn eller administratörsroll, och andra volontärers födelsedatum visas inte. Skottårsfödelsedag räknas som 1 mars under år utan 29 februari.

När närvaromodulen är aktiv ligger **Jag är här direkt under Mina bokningar** i menyn. Praktisk information har infällda grupper: **Inför och under ditt pass** (adress, aktuella rutiner, överlämning), **Introduktion och stöd** (introduktion, checklista, kontaktpersoner), **Volontärsträffar** och **Manual**. Länkar till rutiner/checklista/kontakter öppnar rätt grupp automatiskt.

Uppföljning av inaktivitet sker efter **60 dygn** sedan senaste genomförda bokade passet, eller kontots skapande om genomförda pass saknas. Endast aktiva volontärer med aktivt engagemang flaggas. Närvarobekräftelser påverkar inte denna beräkning, och ingen automatisk inaktivering sker.

Vid tilldelad åtkomst till flera katthem hämtar ålderskontrollen registrerat födelsedatum från det ordinarie hemmet via en skrivskyddad databasanslutning, utan att kopiera datumet till den andra profilen eller exponera det i dess svar. Ett känt födelsedatum i ordinarie hemmet går före lokala uppgifter; om det saknas används ett eventuellt lokalt administrerat datum.

## Version 0.6.029 – ändringsbar uppföljning efter 30 dagar
Standardgränsen för uppföljning är nu **30 dygn**, även vid uppgradering från den tidigare fasta 60-dagarsgränsen. Under **Volontärer → Volontärer att följa upp** kan Admin och SA ändra gränsen till 30, 60 eller 90 dagar i en vallista för sitt katthem. Värdet lagras i `activity_settings`, följer med databasbackuper och skyddas med revisionskontroll. Ändringen loggas i adminhistoriken och listan räknas om direkt.

Beräkningen utgår från senaste avslutade bokade passet, eller kontots skapande om sådana pass saknas. Samma inställda frist gäller nya konton. Endast aktiva volontärer med aktivt engagemang flaggas. Ingen automatisk inaktivering, gallring eller e-post sker på grund av uppföljningssignalen. Närvarobekräftelser påverkar inte beräkningen. Äldre dokumentavsnitt med fast gräns på 60 dagar gäller tidigare versioner.

## Version 0.6.030 – incheckning samlad under Mina bokningar
”Jag är här” visas på **samma sida som bokningslistan under Mina bokningar**, direkt efter listan, när närvaromodulen är aktiverad i valt katthem. Den separata menyfliken är borttagen. Bokningar från alla katthem visas som tidigare, men närvarodelen gäller valt katthem och är märkt med katthemmets namn. QR-länken och startsidans knapp leder till samma sida och rullar till närvarodelen. Dagens pass kan bekräftas även efter passets start; spontana insatser och ångring finns kvar. Bakgrundsuppdateringen fungerar i den samlade vyn. Modulavstängning döljer delen; bokningslistan fungerar oberoende av modulen.

## Version 0.6.031 – volontären kan ange födelsedatum
Under **Mitt konto → Min profil** kan volontären själv lägga in sitt födelsedatum när uppgiften saknas. Efter sparandet låses datumet för volontärens egen redigering. Admin och SA kan fortsatt lägga till och rätta det via volontärprofilen. Servern tillåter första registreringen och oförändrat datum men avvisar egen ändring/radering av ett redan registrerat datum. Giltiga datum, inga framtida datum och revisionsskydd gäller som tidigare. Åldersreglerna gäller direkt utifrån det sparade datumet. Detta ersätter den tidigare regeln att endast admin kunde fylla i datumet även första gången. Uppgiften är självrapporterad och innebär ingen extern åldersverifiering.

## Version 0.6.032 – skyddad visningsdator och kortlivad QR-incheckning
Visningslänken behöver nu en godkänd webbläsare. Öppna den fullständiga länken på katthemmets dator, kontrollera dess registreringskod och låt **SA** godkänna koden i **Systeminställningar → Visningsskärm för schemat → Hantera visningslänk → Godkänd visningsdator**. Koden gäller tio minuter. Flera godkända webbläsare per katthem kan vara aktiva samtidigt. SA väljer en dator i listan för att byta namn eller återkalla just den datorn. Admin kan fortfarande skapa/återkalla länken men inte godkänna webbläsare. **Äldre länkar måste registreras efter uppgraderingen**. Skapa ny länk återkallar samtliga visningsdatorer och deras mobilbehörigheter.

Under **Godkänd visningsdator** kan SA ange ett valfritt **Visningsnamn**, till exempel *Värnamo – schemadator*. Spara visningsnamn ändrar etiketten på en godkänd webbläsare utan ny registrering. Namnet visas i administrationen. Åtkomsten styrs fortsatt av webbläsarens godkännande.

Spara hela visningslänken som favorit i en vanlig webbläsarprofil och öppna samma favorit efter omstart. Om webbläsarens godkännande försvinner kan SA registrera den igen med samma visningslänk. Registreringskoden gäller i tio minuter även om sidan laddas om i samma webbläsarprofil. Vid registreringsfel kan skärmen göra ett nytt försök.

Nyskapade schemalänkar använder **/s** och registreringslänkar **/r**, med en kompakt nyckel efter `#`. Nyckeln har fortsatt 256 bitar. Äldre länkar med katthemsparameter fungerar tills de återkallas eller ersätts. Webbläsarlåset och tidigare godkända visningsdatorer fungerar med båda länkformaten.

Godkännandet använder en slumpad 256-bitars webbläsarnyckel i HttpOnly/SameSite=Strict-cookie, Secure och __Host-prefix i produktion. Endast hash lagras i registret. Nyckeln gäller upp till ett år. Länk utan cookie, fel katthem och återkallad webbläsare ger ingen schemaåtkomst och kan inte bekräfta från skärmen. Rensad cookie, annan webbläsare eller återställning från säkerhetskopia kräver ny registrering. Skyddet binder till webbläsarprofilen, inte fysisk hårdvara; det skyddar inte mot kopiering av en hel profil eller fysisk åtkomst till en redan godkänd dator.

När närvaromodulen är aktiv genererar den godkända skärmen en signerad QR-kod per minut. Koden upphör vid nästa minutgräns, skickas i URL-fragment och är bunden till katthem, godkänd enhet, dess revision och modulens revision. Ändrade koder, fel katthem, gammal minut, modulavstängning/återaktivering och återkallad enhet nekas. Skärmen döljer utgången QR och hämtar en ny kod automatiskt.

Efter inloggning växlas giltig QR mot **fem minuters** bekräftelserätt, bunden till just portalsessionen och katthemmet. Om inloggningen tar så lång tid att QR-koden har gått ut behöver volontären skanna den aktuella koden igen. Mina bokningar visar bekräftelser och egen ångring även utan ny QR; knappar för nya mobilbekräftelser kräver giltig bekräftelserätt. Servern kontrollerar detta, även för admin och SA, och en betrodd intern markering krävs i katthemsprocessen. En förfalskad klientheader ger ingen behörighet. GET /api/presence/qr lämnar inte längre en utskrivbar återanvändbar kod. Bokade kan fortsatt bekräfta från namnlistan på den godkända skärmen om det separata tillvalet är aktiverat. Spontana insatser går via QR och personlig inloggning.

Modulen kan fortsatt stängas av per katthem. Avstängning, länkrotation och återkallat enhetsgodkännande spärrar även tidigare mobilbehörigheter. QR-behörigheter hålls bara i minnet och försvinner vid omstart. Enhetsregistreringar tas bort ur säkerhetskopior så att återkallat godkännande inte återkommer vid återställning. Endast godkännande/återkallande loggas, aldrig enhetsnyckel, QR-token eller individuella skanningar. Befintliga regler om frivillighet, ingen timmätning och att saknad bekräftelse inte räknas som frånvaro gäller oförändrat. Det här försvårar sparade länkar och foton; det verifierar inte fysisk plats och hindrar inte direkt vidarebefordran av en aktuell kod.

## Version 0.6.033 – valbart läslås och två socialiseringspass
SA kan slå på eller av **Kräv godkänd webbläsare för att läsa schemat** under Systeminställningar → Visningsskärm för schemat → Hantera visningslänk. Inställningen gäller per katthem och är **avstängd från början**, även vid uppgradering. Vanliga admins får inte ändra inställningen. Med låset avstängt kan alla med länken läsa det begränsade schemat. Med låset på krävs godkänd webbläsare. Ändring skyddas av revision och loggas; den återkallar gamla QR-token och mobilbehörigheter.

**Incheckning och roterande QR kräver alltid godkänd visningswebbläsare**, oberoende av läslåset. En offentlig läslänk ger därför inga incheckningsrättigheter. Utan läslås kan visningsdatorn välja Registrera för incheckning och visa sin kod för SA. Med läslås visas registreringsrutan direkt. Detta ersätter föregående avsnitts krav att alla äldre läslänkar måste registreras: det gäller bara när SA aktiverar läslåset, eller när incheckning ska användas.

Söndagens socialiseringsgrupp har nu två separata pass, **16–18 och 18–20**, även första söndagen i månaden. Vid uppgradering delas ännu inte påbörjade, genererade framtida 16–20-pass en gång. Gamla bokningar följer med till båda delarna och det första passets boknings-ID behålls. Noteringar följer med och inställda pass förblir inställda. Historik, redan påbörjade pass och egna anpassade pass lämnas orörda. Upprepad start skapar inte extra pass eller bokningar. Nya bokningar och avbokningar görs separat per tvåtimmarspass.

## Version 0.6.034 – tydlig rubrik för incheckning
QR-delen högst upp i det publika veckoschemat har nu rubriken **Incheckning**, ovanför texten Jag är här och hjälper till. Rubriken visas tillsammans med QR-delen när incheckning är tillgänglig på den godkända visningswebbläsaren. Manualerna beskriver placeringen.


## Startsida och separat veckoschema – version 0.6.036

Den befintliga designen, vänstermenyn, färginställningarna, logotypen och administrationens uppdelning behålls. Startsida har lagts till i menyn och öppnas efter inloggning samt via logotypen. Den bygger innehållsmässigt på det ljusa designförslaget, inom portalens befintliga grafiska profil.

- **Startsida:** personlig hälsning, nästa egna bokning i valt katthem, pass med bemanningsbehov inom sju dagar, aktuella nyheter, rutin- och bokningspåminnelser, introduktion, översikt, adress/dörrkod, hopfällbar bokningsvägledning samt genvägar till praktisk information.
- **Veckoschema:** enbart kalendern med veckoval, filter, dagval på mobil, Vecka/Lista, kalenderfiler, bokningsinformation och knappar för att boka eller hantera ett pass. Startsidesinnehållet visas därmed inte ovanför kalendern.
- **Mina bokningar:** fortsatt egna bokningar över tillgängliga katthem och incheckning när den modulen är påslagen. Bokningsregler, åldersskydd, avbokning och behörigheter gäller som tidigare.
- Passrutorna har kompakt, innehållsanpassad höjd. Röd bemanningsvarning går före egen bokningsbakgrund. Grönmarkerad volontär anges separat. På mobil är bokningsknapparna minst 44 pixlar höga.
- På mobil öppnas menyn med Meny. Vid byte av vy är hopfällbara delar infällda; öppna delar bevaras vid uppdateringar i samma vy.
- I volontärvyn heter katalogen **Kontaktpersoner**. Admin och superadmin använder fortsatt **Volontärer** för hanteringen.
- Vid logotypen står **Tassportalen** med valt katthems namn under. Förekommande egen föreningslogotyp finns kvar. Samma benämning används vid inloggning och i webbläsarflikens titel.
- Den publika visningsskärmens QR-del har rubriken **Incheckning**, från den tidigare förberedda uppdateringen. Incheckningens säkerhetsregler och avstängningsmöjlighet behålls.

Manualerna för volontärer, admin och superadmin är uppdaterade. De två tidigare designexemplen sparas separat lokalt för jämförelse; deras alternativa toppmeny respektive sidomeny ingår inte som en generell ombyggnad i denna uppdatering.

Startsidesbilden `public/portal-cat.png` är skapad med det inbyggda bildverktyget som dekorativ miljöbild. Det är inte ett foto av en identifierad katt på hemmet. Prompt: en avslappnad brun tigrerad katt på en elfenbensvit filt i ett ljust katthemsrum, naturligt fönsterljus, varmvit och blek salviagrön bakgrund, realistisk fotografisk stil, liggande format utan text eller logotyp.

**Kontaktpersoner:** i volontärvyn öppnas kontaktlistan utfälld. Volontären kan fälla ihop den under samma sidbesök. När sidan öppnas på nytt visas den utfälld igen. Styrelselistan under Praktisk information och administratörernas volontärsida behåller hopfällbar standardvisning.

Veckovyn behåller även passerade pass i den valda veckan. I Alla pass visas historiken tillsammans med kommande pass. Passerade pass har märkningen Passerat och knappen Visa pass för läsning; nya bokningar på redan påbörjade pass tillåts inte. Ingen ny tidsgräns för radering av gamla pass införs.


### Grundstandard och Djurens Vänners profil

Portalens ursprungliga gröna färger behålls som grundstandard. Egna färger och uppladdade logotyper bevaras. Befintliga profiler skrivs inte över vid uppdateringen.

Djurens Vänners blå profil använder **RGB 1, 42, 94 / #012A5E**, ljus bakgrund och vita ytor. Admin eller superadmin kan välja **Systeminställningar → Grafisk profil → Djurens Vänner – blå profil**, förhandsgranska och spara. Profilvalet behåller uppladdad logotyp och gäller bara valt katthem. **Återställ grön grundstandard** återställer ursprungliga färger och standardlogotyp. Huskvarnas befintliga sparade blå huvudfärg fungerar även utan att en ny profil väljs.

Huvudfärgen används på knappar, rubriker, menyval och länkar. Röda bemanningsvarningar och gröna statusmarkeringar är oberoende av profilfärgen. Ett eget underbemannat pass har röd bakgrund och separat grön text för den egna bokningen; vanliga egna bokningar har ljusgrön bakgrund. Visningsskärmen fick rubriken Incheckning ovanför QR-koden. Incheckningens säkerhetsregler och möjlighet till avstängning är oförändrade.

## Menykolumn och portalnamn – version 0.6.037

Menykolumnen är 270 px på större skärmar och 255 px i smalare datorfönster. Tassportalen hålls på en rad vid logotypen. På mobil används fortsatt hopfällbar meny och mindre logotyp; på de smalaste skärmarna anpassas även namnets textstorlek. Manualerna är uppdaterade.

Logotypens motiv visas i en fast yta vid byte av katthem: 62 × 62 px på dator och 36 × 36 px på mobil. Vita och transparenta yttermarginaler i olika bildfiler jämnas ut för visningen, utan att originalfilerna ändras. Bildens proportioner och hela motivet bevaras.

## Tydligare vänstermeny – version 0.6.038

Menyn har grupperna **Vardag**, **Information och gemenskap** samt **Administration** för behöriga roller. Vardag innehåller Startsida, Veckoschema och Mina bokningar. Information och gemenskap innehåller Anslagstavla, Praktisk information, Kontaktpersoner och Kattakademin där den är tillgänglig. Administrationsgruppen innehåller Bemanning, Volontärer, Aktiviteter och intresse, Utbildningsöversikt, Statistik och Systeminställningar enligt roll.

Enhetliga linjeikoner används för menyvalen. Aktiv sida har ljus bakgrund och en smal markering i valt katthems huvudfärg. Mitt konto och Logga ut är samlade under profilen längst ned. På mobil finns även dessa val inne i den hopfällbara menyn. De tidigare menybredderna och jämna logotypstorlekarna behålls. Alla tre rollmanualer är uppdaterade.

## Linjerade block på startsidan

Välkomstsektionen, informationsblocken och genvägarna använder lika breda kolumner och samma mellanrum vid respektive skärmbredd. Blockens inner- och ytterkanter linjerar även i smalare dator- och surfplattefönster. På mobil staplas blocken i en kolumn. Manualen för alla roller är uppdaterad.

Under **Mitt konto** visas **Min profil** före **Byt lösenord**, för volontärer, admin och superadmin.

## Kompakta volontärskort

Volontärslistan använder tre kolumner på stora skärmar, två på mindre och en på mobil. Vita kort har initialer, namn, roll, eventuellt uppdrag och ansvar, e-postlänk samt genomförda pass. Tomma ansvarsbeskrivningar och upprepat katthemsnamn utelämnas. Grönmarkering visas med kant och text; introduktion som pågår har egen status. Visa profil ligger i kortets nederkant. Alla befintliga sökfilter och profilåtgärder finns kvar, med nya filter för styrelse, administratörer och volontärer.

Styrelsemedlemmar märks **Styrelse** i korten. När superadmin sparar en styrelsemedlem med volontärbehörighet får kontot automatiskt adminbehörighet; superadminbehörighet bevaras. Befintlig regel att endast superadmin får ändra administratörsbehörigheter gäller även denna befordran. Borttagen styrelseroll tar inte automatiskt bort en separat adminbehörighet.

### Uppföljning av nyregistreringar

När admin eller superadmin godkänner en volontäranmälan via registreringslänken skapas kontot. Portalen skickar högst ett mejl per dygn i fem dygn från godkännandet, inklusive välkomstmejlet. Varje mejl har en engångslänk för att välja lösenord. Utskicken upphör när lösenordet har valts. Från dag fem visas en notis med namnen på de personer som fortfarande saknar eget lösenord på startsidan för styrelsen, admin och superadmin i det berörda katthemmet.

### Färgmarkering för volontärer

Volontärlistan och profilvyn visar orange för nya aktiva volontärer tills tre praktiska introduktionspass är genomförda och introduktionen är godkänd för självständig bokning. Efter godkännandet är markeringen neutral fram till grönstatus. Den befintliga grönmarkeringen gäller som tidigare vid klar checklista och minst tio kvalificerande arbetspass eller manuell grönmarkering. Admin och superadmin behåller sin befintliga grönstatus.

## Kontaktansvar för styrelsen

Admin och superadmin anger Kontaktansvar under Volontärer → Visa profil → Redigera profil: **Huskvarna**, **Värnamo** eller **Båda katthemmen**. Fältet börjar tomt; det härleds inte från arbetsplats eller inloggningsbehörighet. Kontaktansvar ändrar inte roll, aktivering eller katthemsåtkomst. Befintliga profiler behåller sina uppgifter.

Kontaktpersoner och Praktisk information använder kompakta kort med initialer, namn, styrelseuppdrag, kontaktansvar och telefon/Messenger. Personer för valt katthem visas först, följda av övriga tillgängliga kontakter. Kontaktansvar som saknas visas som Ej angivet. Kort har två kolumner på dator och en på mobil; Kontaktkorten har ingen knapp för telefonredigering. Admin och SA ändrar telefonnummer under Volontärer → Visa profil → Redigera profil. Alla rollmanualer är uppdaterade.

Kontaktansvar följer profilens befintliga synkronisering mellan katthem med explicit tilldelad åtkomst. Sedan 0.6.064 uppdateras kontaktansvar gemensamt med telefon och Messenger; lokala avvikelser används inte längre. Fältet ger inte nya personer åtkomst eller exponerar profiler från andra katthem utan befintlig koppling.

Uppföljning har fasta alternativ: **30, 60 eller 90 dagar**, med 30 som standard. Äldre andra värden anpassas uppåt till närmaste alternativ, högst 90 dagar (exempel: 45 blir 60). Befintliga 30/60/90 bevaras. Ingen automatisk inaktivering sker.

Ortnamnet visas genomgående som **Huskvarna**, även i kontaktansvar, katthemsval och manualer. Äldre alternativa ortnamn i katthemsregistret och profilernas katthemsfält normaliseras till Huskvarna. Interna kontaktansvarsvärden och äldre ortalias fungerar fortsatt för befintliga uppgifter.

## Välkomstmejl för nya konton

Nya inloggningskonton får ett välkomstmejl med ämnet **Välkommen till Tassportalen – välj ditt lösenord**. Mejlet innehåller en engångslänk som gäller i 24 timmar och leder till val av eget lösenord. Lösenord skickas aldrig i mejlet. Detta gäller skapande via volontärprofil, separat kontoregistrering och CSV-import samt första inloggningskontot för en tidigare profil. Befintliga konton, automatiska katthemskopplingar och exempelkonton får inga välkomstmejl vid uppgradering. Ordinarie lösenordsåterställning gäller fortfarande i 30 minuter.

Utskicket köas i samma databastransaktion som kontot och överlever omstart. Aktiverad e-post och rätt publik portaladress behövs; utan fungerande e-post visas väntande status. Högst tio mejl behandlas per körning; bakgrunden kör varje minut. Vid fel görs högst sex försök med fem minuters mellanrum. Token lagras bara som hash. Kontot kvarstår om mejltjänsten är tillfälligt otillgänglig. Lokala testadresser och interna kopplingsadresser får inga mejl.

Admin/SA ser status under **Volontärer → Visa profil → Kontohantering** och kan välja **Skicka ny inbjudan** för nya konton som ännu inte valt eget lösenord, enligt ordinarie behörighetsregler. Inga mejl eller lösenordslänkar visas i profilsvaren. Avstängda konton får inga utskick. En utgången länk kan ersättas via Glömt lösenord eller en ny inbjudan.

Det befintliga registreringsformulärets tillfälliga lösenord finns kvar som reserv. Volontären behöver inte få detta om välkomstmejlets länk används. Det är inte möjligt att välja lösenord enbart genom att känna till någon annans e-postadress.


### Introduktionsuppmaning i välkomstmejlet

Välkomstmejlet innehåller ett permanent avsnitt **Ditt nästa steg** som hänvisar till introduktionsstegen på startsidan, aktuella rutiner, checklistan och praktisk introduktion med en erfaren volontär.

Ett tillfälligt tillägg förklarar att även redan erfarna volontärer går igenom portalens introduktion för att kunna stötta nya. Admin kan bekräfta tidigare praktisk introduktion; den behöver inte göras om enbart för införandet av portalen. Tillägget följer med välkomstmejlen fram till **1 januari 2027 kl. 00.00 Europe/Stockholm**, motsvarande **31 december 2026 kl. 23.00 UTC**. Därefter utelämnas hela tillägget automatiskt medan den vanliga introduktionsuppmaningen finns kvar.

Datumet kontrolleras när varje mejl skickas, även vid köade utskick, återförsök och nya inbjudningar. Redan skickade mejl, lösenordslänkens giltighet och introduktionskrav påverkas inte.



## Grafisk profil på det publika veckoschemat (0.6.042)

Visningssidan följer valt katthems sparade färger och uppladdade logotyp från Systeminställningar → Grafisk profil. En profiländring hämtas automatiskt med schemat. Passkorten har rundade hörn och färgad överkant som i portalen. Röda bemanningsvarningar har en egen statusfärg. På breda skärmar visas sju dagar sida vid sida med större text för läsning på avstånd.


## Spara inställningar för båda katthemmen (0.6.043)

Superadmin kan välja gemensam sparning i Grafisk profil, Moduler → Närvarobekräftelse och E-postinställningar. Formuläret visar vilka katthem som omfattas. Standardvalet är det katthem du arbetar i. Vid en samtidig ändring behöver du öppna inställningarna på nytt innan du sparar gemensamt.

- Grafisk profil sparar färgerna och logotypen på de angivna katthemmen.
- Närvaromodulen får samma av/på-inställning på katthemmen. Vid avstängning rensas dagens bekräftelser och senaste närvarodatum för de katthem som omfattas.
- E-post sparar Gmail-adress, portaladress, e-postaktivering samt mottagare och intervall för schemalagda CSV-exporter. CSV-exporterna från båda hemmen går till Gmail-adressen i formuläret. Om adressen är ny på något av hemmen behöver du ange applösenordet. Ett tomt lösenordsfält bevarar det sparade lösenordet för samma adress på respektive hem. Varje hem har sitt eget utskicksschema och exportunderlag.

## Snabbare startsida och visningsskärm (0.6.044)

Startsidan visar samma kattbild i WebP. Webbläsaren väljer mellan 480 och 960 pixlars bredd utifrån visningsytan och skärmens pixeltäthet. Originalbilden i PNG finns kvar. Visningsskärmen hämtar fortfarande aktuella uppgifter var femte sekund och ritar om passkorten när deras innehåll eller möjlighet till incheckning ändras. QR-kodens giltighet och kontrollen av visningslänken fungerar som tidigare.

Under Volontärer → Filtrera finns valet **Tillfälligt godkända checklistpunkter**. Det visar profiler i valt katthem där minst en okryssad checklistpunkt för tillfället uppfylls genom ett administrativt godkännande.

## Alfabetisk volontärlista

Admin och superadmin ser volontärlistan uppdelad efter förnamnets första bokstav. Sektionerna följer svensk bokstavsordning med Å, Ä och Ö sist. Varje rubrik visar antalet personer i det aktuella sök- och filterurvalet. Namn inom sektionen sorteras också på svenska. Namn som börjar med andra tecken samlas under #. Accenter som É samlas under grundbokstaven E, medan Å, Ä och Ö är egna sektioner.

Bokstavsraden hoppar till sektionens rubrik och flyttar tangentbordsfokus dit. Bokstäver utan synliga personer är inaktiva. Sökning och befintliga filter gäller hela listan; tomma sektioner döljs och antal uppdateras direkt. Profilknappar och behörigheter fungerar som tidigare. På mobil visas ett kort per rad och bokstavsraden kan rullas i sidled. Kontaktpersonslistan för volontärer påverkas inte.

## Senast inloggad i volontärprofilen

Admin och superadmin ser **Senast inloggad** under Visa profil, med datum och klockslag i Europe/Stockholm. Endast lyckad autentisering uppdaterar `users.last_login_at`. Misslyckade försök, läsning av sidor, bakgrundsuppdateringar och internt skapade sessioner vid byte av katthem räknas inte som inloggning. Kopplade profiler visar den ordinarie kontoinloggningens tid. Uppgiften behålls vid flytt av konto och rensas vid gallring när identiteten raderas.

Äldre uppgifter fylls inte i eller gissas från kontots ålder. Innan en lyckad inloggning registrerats står Ingen inloggning registrerad ännu. Tiden visas bara i den privata volontärprofilen, inte i offentliga scheman eller volontärernas kontaktlistor. Den är separat från Senast på plats och bekräftar inte fysisk närvaro eller arbetstid. Ingen historik över enskilda inloggningar sparas av funktionen.

## Deltagarnamn i inloggat veckoschema

Inloggade volontärer ser bokade personers namn på passkorten i både veckovy och listvy samt i passdialogen. Samma `displayNames`-regel som på schemavisningssidan används: förnamn och bara de efternamnsbokstäver som behövs för att särskilja lika förnamn. Namnen levereras som `slots[].names` och uppdateras med ordinarie schemahämtning efter bokning eller avbokning. Inställda pass har en tom namnlista.

Andra personers boknings-id, användar-id, e-post och privata profiler lämnas inte ut till volontärer. `bookings` innehåller fortsatt bara den egna personens bokningar. Admin och superadmin behåller den fullständiga deltagarlistan och bokningshanteringen. Namnvisningen kräver inloggning och åtkomst till valt katthem och är oberoende av den separata visningsskärmens inställningar.

## Tydlig portaladress i volontärmejl

Välkomstmejl, lösenordsåterställning, passpåminnelser och ändrings-/inställelsemejl har en separat avslutning med rubriken Hitta tillbaka till Tassportalen, raden Portalens adress och tips om att spara ett bokmärke. Den vanliga adressen hämtas från den konfigurerade portaladressens origin (t.ex. https://katthem.teed.se); den innehåller varken återställningstoken eller katthemsparametrar. Vid domänbyte följer nya mejl den sparade adressen. Personliga engångslänkar och befintliga länkar till rätt katthem behålls separat. Redan skickade mejl och redan köade ändringsmejl skrivs inte om.

## Läs checklistans framsteg i volontärprofilen

Admin och superadmin ser antal klara punkter under Introduktion i volontärprofilen och i Granska introduktion. Visa introduktionschecklista öppnar en läsvy med varje tillämplig punkt markerad Klar eller Återstår, grupperad enligt personens checklista. Kryss och introduktionsgodkännanden ändras inte av läsvyn.

`GET /api/engagements/:id/checklist` kräver admin eller superadmin och använder valt katthems behörigheter. Volontärer får inte läsa andras framsteg. Gallrade och okända konton returnerar 404. Andra metoder nekas. Äldre godkända introduktioner får fortsatt sin tidigare uppsättning tillämpliga punkter.

## Katthemmets namn i CSV-mejl

Automatiska och manuella CSV-exporter anger katthemmets aktuella namn i både ämnesraden (`Huskvarna – CSV-export ÅÅÅÅ-MM-DD`) och första raden i mejltexten (`CSV-export från katthem: Huskvarna`). Namnet hämtas vid utskick från katthemsregistret, så även framtida namnbyten slår igenom utan att utskicksschemat behöver startas om. Separata katthem fortsätter skicka var sitt underlag, även med samma mottagaradress. Tidigare skickade mejl ändras inte.

## Rättad manuell grönmarkering

En sparad manuell grönmarkering (`green_manual`) räknas nu i den gemensamma grönstatusen. För volontärer krävs en komplett introduktionschecklista samt antingen manuell markering eller minst tio genomförda pass. Sparade manuella markeringar börjar gälla vid nästa hämtning utan att sättas på nytt. Om ett kryss tas bort upphör grönstatusen tills checklistan är komplett igen. Intro-godkännande är separat och ersätter inte checklistan.

Den egna checklistan använder fortsatt `PATCH /api/checklist` med det inloggade kontots id. Från 0.6.086 kan admin och superadmin även granska och spara godkända punkter åt volontärer via den särskilda administrationsvägen. Den egna checklistvägen ger fortfarande ingen rätt att ändra någon annans kryss.

För styrelse- och administratörskonton visar profilen en förklaring i stället för den tidigare låsta introduktionsrutan. Grönstatus genom rollen säger inte att frågorna har besvarats; faktisk checklistprogress visas separat. Volontärernas godkännanderuta fungerar som tidigare.

### Mobilbredd (0.6.050)
Långa e-postadresser och länkar bryts över rader i huvudinnehåll, sidhuvud och dialoger. Flex- och gridinnehåll får krympa till tillgänglig bredd. Mobilhuvudet placerar logotyp och meny i separata kolumner utan överlappning. Formulär använder en kolumn vid högst 600 px och textfält minst 16 px på mobil för att undvika automatisk inzoomning vid fokus i iOS. Ingen global döljning av horisontellt överflöde används; innehållet förblir tillgängligt.

Bokningsdialogen visar Boka det här passet med namn, datum och klockslag samt huvudknappen Bekräfta bokning av detta pass. Återkommande bokning ligger separat under Boka det här passet återkommande, hopfällt från början. Ordinarie bokningsregler, avbokning och adminverktyg är oförändrade. Ingen extra informationsruta har lagts ovanför veckoschemat.

Vid sparning av **Introduktion genomförd och godkänd** får portalen bara tillbaka volontärens introduktionsstatus och eventuell plats i listan över väntande introduktioner. Den öppna profilen uppdaterar kryssrutan och meddelandet på plats. Volontärslistan byggs inte om.

### Cachevalidering och mindre svar

JavaScript och CSS i den inloggade portalen valideras med ETag. Oförändrade filer återanvänds från webbläsarens cache. När manuell grönmarkering sparas från en volontärprofil skickar servern tillbaka ändrad grönstatus och berörda pass, och volontärprofilen ligger kvar öppen.

Visningsskärmen skickar en revisionsnyckel för veckoschemat. Servern kontrollerar visningsbehörigheten vid varje anrop, men utelämnar passkorten om schemat är oförändrat. Incheckning, QR-kod och status hanteras i varje svar.

## Bemanning för ett eller flera katthem

I Bemanning kan styrelsemedlemmar med administratörsbehörighet för flera katthem välja Huskvarna, Värnamo eller Alla mina katthem. Vyn börjar på valt katthem. Det gemensamma valet visar kommande pass i datumordning med katthemmets namn och samma filter för pass som behöver stöd. När ett pass hanteras från ett annat katthem växlar portalen till det katthemmet. Vid förhinder mindre än 24 timmar före ett pass meddelar volontären fortfarande katthemmets bemanningsgrupp i Messenger.

## Uppföljningsmejl efter 60 dagar

Admin kan under **Volontärer → Volontärer att följa upp** öppna inställningen för 60-dagarsmejl. Utskick är avstängda från början per katthem. Förhandsgranskningen visar aktuella mottagare innan admin aktiverar funktionen. E-post måste vara konfigurerad.

Aktiva volontärer får ett mejl per uppehåll efter 60 dagar från sitt senaste avslutade bokade pass, eller från registrering för den som saknar avslutade pass. Volontären loggar in och bekräftar under **Mitt konto → Mitt engagemang**, där det också går att pausa eller avsluta enligt vanliga regler. Admin ser skickade mejl och bekräftelser i samma uppföljning. Ett uteblivet svar påverkar varken konto, bokningsbehörighet eller gallring. Tillfälliga leveransfel prövas igen högst sex gånger totalt.

## Upprepad CSV-import

CSV-importen jämför e-postadresser utan skillnad på stora/små bokstäver och utan omgivande blanksteg i det valda katthemmet. Förhandsgranskningen returnerar nya användare och en lista över överhoppade rader med orsak. Vid bekräftad import görs kontrollen igen i samma skrivtransaktion som skapar kontona, så en adress som tillkommit efter förhandsgranskningen hoppas över. Nya konton och välkomstkö skapas atomiskt. Återimport ändrar inga befintliga konton eller skapar nya välkomstinbjudningar åt dem. Alla-överhoppade är ett giltigt resultat med noll nya konton. Felaktiga värden och felaktigt CSV-format stoppar fortfarande importen före kontoskapande.

## Lokala tillfälliga konton och mejl

Adresser som slutar på `.local` (utan skillnad på stora/små bokstäver eller omgivande blanksteg) är lokala tillfälliga konton. De kan importeras men köas inte för välkomstmejl och får inte återställningsmejl, passpåminnelser eller ändrings-/inställelsemejl. Den gemensamma mejlleverantören stoppar också sådana mottagare före Gmail/Resend som extra skydd. Redan köade ändringsmejl till .local skickas inte och räknas inte som väntande eller misslyckade. Vid lokal inloggning kan ett känt tillfälligt lösenord anges i CSV-filen; ingen lösenordslänk skickas.

## Checklistan behåller scrolläge vid sparning

Efter att en introduktionspunkt sparats hämtas aktuell status och sidan uppdateras med den synliga checklistpunkten kvar på samma plats i visningsytan. Tangentbordsfokus, öppna avsnitt och andra pågående checklistval bevaras. Scrollpositionen fångas precis före omritningen, så användaren kan fortsätta rulla under sparningen. Ett svar från ett tidigare katthem eller konto får inte rita om den aktuella vyn. Om krysset sparats men statusuppdateringen misslyckas anges detta utan att den sparade ändringen återställs i gränssnittet.

### Whiteboardtavlor vid överlämning (0.6.054)
Praktisk information → Inför och under ditt pass → Överlämning mellan pass och användarmanualen hänvisar till båda tavlorna. Kontorets tavla används för sådant som inte hanns med under föregående pass och som behöver göras klart. I köket finns information om rummen och mediciner. Volontärerna hänvisas till att läsa båda tavlorna när de kommer. Vid avslutat pass ska de som lämnar uppdatera kontorets tavla med det som inte hanns med och behöver göras klart av nästa pass. Medicinering följer fortsatt papperslistan på katthemmet.

### Menyn ligger kvar vid rullning (0.6.055)
På datorn ligger sidomenyn fast mot visningsytans överkant och huvudinnehållet behåller sin egen kolumn. På mobil är sidhuvudet med logotyp och menyknapp klistrat högst upp. Höjden begränsas till den tillgängliga skärmen (dvh där det stöds). Långa menylistor rullas internt så att logotyp och menyknapp ligger kvar, även på låga skärmar.

## Ta bort checklistpunkter och hantera administratörers status

Admin och superadmin kan välja Ta bort punkt för både befintliga och nya punkter i checklistredigeraren. Minst en punkt måste finnas kvar i varje avsnitt. Redigeraren spärrar Ta bort punkt för den sista frågan och tar aldrig automatiskt bort ett avsnitt. Servern nekar tomma avsnitt och sparning som minskar antalet avsnitt. Lägg till en ersättningsfråga först om den sista behöver bytas ut. Först Spara checklista skriver ändringarna; Avbryt lämnar mallen oförändrad. Borttagna punkter filtreras ur tillämpliga krav även i äldre revisioner. Sparade progressrader bevaras, men pensionerade id:n räknas varken som krav eller färdiga punkter. Nya punkter omfattas fortsatt av valet nya/pågående eller alla, och gamla godkännanden återkallas inte av mallredigering.

Under Visa profil → Engagemang och status finns Ändra status / pausa. SA kan hantera även andra admins och styrelsemedlemmar; vanliga admins kan fortsatt bara ändra volontärers status. Statusändringen använder den befintliga serverkontrollen och revisionsskyddet. Paus kräver framtida uppföljningsdatum och att kommande/pågående pass hanteras först. Konto, administratörsbehörighet och styrelseuppdrag behålls. Paus stoppar nya bokningar men stänger inte av inloggningen och leder inte till gallring.

## Manual: lägga till personlig Messenger-profil

Volontär- och adminmanualerna har ett eget avsnitt Lägg till din Messenger-profil. Det beskriver Mitt konto → Min profil → Messenger-länk → Spara min profil, fullständig HTTPS-adress, ett tydligt m.me-exempel, skillnaden mellan användarnamn och visningsnamn samt mellan en personlig Messenger-länk och en vanlig Facebook-profillänk. Det uppmanar personen att använda en länk till sig själv, inte till någon annans konversation, och att kontrollera rätt mottagare. Felsökning, tomt frivilligt fält och borttagning av en gammal länk förklaras. Adminmanualen anger också vägen via en annan persons volontärprofil. Kontaktlänken visas enligt befintliga behörigheter; denna dokumentationsändring ändrar inga profil- eller åtkomstregler.

## Pausade styrelsemedlemmar och kontaktlistor

Kontaktlistorna under Kontaktpersoner och Praktisk information använder samma urval: aktiv/stödjande profil, aktivt konto om ett sådant finns och aktivt engagemang. Pausade, inaktiva och avslutade personer visas inte, även om styrelseuppdrag eller administratörsroll finns kvar. Admin och SA behåller åtkomst till den privata profilen för hantering och återaktivering. Döljningen gäller valt katthem och ändrar inte rollen eller uppdraget.

## Bekräftad avbokning vid administrativ statusändring

När admin eller SA ändrar en persons status till pausad, inaktiv eller avslutad visar formuläret en hämtad lista över kommande/pågående bokningar i valt katthem. En obligatorisk ruta bekräftar att listan kontrollerats och att dessa bokningar avbokas automatiskt. Servern kräver `cancel_bookings: true` för att ta bort sådana bokningar; annars måste de hanteras separat. Bokningar hämtas på nytt under skrivlåset, åldersregeln kontrolleras för alla berörda pass och avbokning samt statusändring genomförs atomiskt. Stale revision, ogiltig paus eller sista myndiga med minderåriga medför rollback av allt. Avslutade pass, redan inställda pass och andra personers bokningar lämnas kvar. Detta gäller administrativa statusändringar, inte personens egen paus/avslut. Behörigheter mellan admin och SA är oförändrade.

## Sökning i manualen

Sök i manualen filtrerar och öppnar avsnitt som matchar alla angivna ord i rubrik eller brödtext. Sökningen gäller endast avsnitt som redan är tillgängliga för den inloggade rollen. Skiftläge och diakritiska tecken ignoreras. Antal matchande avsnitt och tomt resultat visas. Rensa sökning visar avsnitten igen och återställer deras tidigare öppet/stängt-läge.

### Händelser med eget bemanningsbehov
Admin skapar eller ändrar händelser under Anslagstavla → Händelser. Beskrivning, datum och tid delas mellan startsidans Kommande händelser och veckoschemat (märkt Event). Ange 1–500 personer som behövs och valfritt deltagartak. Taket är en hård gräns som kontrolleras i bokningstransaktionen; utan tak gäller ingen allmän bokningsrekommendation för händelser. Ett tak måste vara minst behovet och antalet befintliga bokningar. Ändringar behåller deltagarna. Vanliga pass påverkas inte.

### Gemensamma event och eventansvar

Öppna **Aktiviteter och intresse → Skapa händelse för flera katthem**. Alla katthem där administratören har behörighet är förvalda. Välj **Redigera händelse** på en befintlig gemensam händelse för att uppdatera den i alla deltagande hem.

Även formulären **Skapa händelse** och **Ändra / boka om händelse** låter administratörer markera ytterligare katthem under **Visa händelsen i**. En lokal framtida händelse omvandlas till en gemensam händelse i samma transaktion som anmälningarna flyttas. Den visas en gång i varje valt hem och har ett gemensamt deltagartak. Administratören behöver behörighet i alla valda hem. Manuella deltagarnamn behöver hanteras före omvandlingen. Gemensamma händelser skickar inga separata ändringsmejl.

Gemensamma event lagras en gång i portalregistret (`shared_events`, `shared_event_bookings`) med kanonisk kontoidentitet (hemmakatthem + användar-id). SA och admin i samtliga deltagande hem kan skapa event och tilldela aktiva eventansvariga. Tilldelningen gäller bara eventet; den skapar inga adminroller eller åtkomstbidrag till andra hem. Eventansvariga hanterar information, deltagare och inställning av sina event. SA har alltid åtkomst. En valfri fördelning mellan hem är en målsättning, inte en kvot.

Event visas på deltagande hems startsida, inloggade veckoschema och begränsade schemavisning, samt i Mina bokningar och den samlade kalenderexporten. Den publika schemavisningen följer hemmets inställning för förnamn och visar inga konto-id, kontaktuppgifter eller administrationsåtgärder. Gemensamma event har ingen närvaroknapp. Bokning är unik per kanonisk identitet. Deltagartak och sista vuxen kontrolleras under en gemensam skrivtransaktion. Okänd ålder tillåts men räknas inte som vuxen utan en administratörs bekräftelse på att personen är myndig. Egna avbokningar stängs 24 timmar före start; eventansvarig kan hjälpa till senare. Introduktionsgränsen inkluderar gemensamma event. Överlappande pass och event kräver bekräftelse.

Gemensamma event skickar ännu inga egna ändringsmejl och ingår inte i de lokala automatiska passpåminnelserna eller individuella kalenderprenumerationerna. Ändringar syns i eventet och schemat. Statusbyte och kontoflytt stoppas tills kommande gemensamma event har avbokats separat; lokala arbetspass behåller befintlig automatisk avbokning. Gemensamma event finns i portalregistrets databas och följer den vanliga databasbackupen.

### Valbara arbetsrutiner per passtyp
Gemensamma städrutiner är fortsatt standard. Redigeraren kan aktivera tre kompletterande rutintexter (`morning`, `afternoon`, `evening`). Starttid avgör texten: före 12, 12–18 respektive från 18. Endast `regular`-pass visar texterna, inklusive extra arbetspass. Textvalet lagras separat för permanent rutin och tillfällig period; revisionsskydd gäller båda. Avaktivering sparar `types: null`. Gemensamma dagliga och veckovisa texter finns kvar. Digitala rutinbekräftelser och introduktionsgodkännanden ändras inte automatiskt.

### Eventpass räknas som arbetspass
Lokala och gemensamma event ger ett genomfört pass per bokad person efter sluttiden, om eventet inte är inställt. Gemensamma event läses från den centrala bokningen för ordinarie kontoidentitet; skuggkonton och flera deltagande hem skapar inga extra poäng. Det totala antalet visas i profilstatistiken och påverkar senaste aktivitet i uppföljningen. Event och volontärsträffar ger ingen merit för automatisk grönmarkering; endast arbetspass på katthemmet (andra typer än `event`) räknas mot tiopassgränsen. Separata kvalificerande arbetspass visas i profilen och bevaras separat vid kontoflytt och anonymisering. Manuella grönmarkeringar och administratörers rollmarkering följer befintliga regler. Bokningar på gemensamma event ingår även i introduktionens tre bokningar och i den visade återstående mängden. Närvaromodulen är separat och påverkar inte räkningen. Vid kontoflytt flyttas den centrala bokningsidentiteten; eventpoäng bakas inte dessutom in i lokala överförda pass.

### Samordnare
Rollen `coordinator` ger bemanningsöversikt samt rätt att boka och avboka pågående/kommande arbetspass åt deltagare i valt katthem. Återkommande bokning stöds och åldersregeln gäller. Rollen är separat från admin; administrativa API:er, konton, privata profiler, introduktionsgodkännanden, checklistemallar, rutinredigering och systeminställningar är fortsatt spärrade. Bokningslistor innehåller nödvändiga namn och boknings-id men inga e-postadresser. Lokala event administreras av admin; gemensamma event kräver separat eventansvar. Samordnare blir inte automatiskt gröna, utan följer samma introduktions-, erfarenhets- och aktivitetsregler som volontärer.

Admin och SA kan utse och ta bort samordnare via volontärprofilens rollknapp i det valda katthemmet. Admin måste administrera hemmet; SA har åtkomst till alla. Även tilldelade konton från andra hem stöds, och endast den lokala tilldelningen ändras. SA kan dessutom välja rollen i profilens behörighetsfält och tilldela ny separat åtkomst i andra hem. Befintliga extra tilldelningar bevaras när behörighetstabellen migreras. Ändringar och återkallelser kontrolleras på servern vid varje begäran.

### Kontroll efter publicering
Efter push kontrolleras den verkliga driftsidans hälsokontroll, versionsnummer, nödvändiga resurser och API-svar. Pågående driftsättning följs med begränsade återförsök. Observerad otillgänglighet rapporteras direkt; kvarstående fel eller en overifierad version ska framgå tydligt. Dessa kontroller är grundläggande driftkontroller och ersätter inte tester av alla funktioner.

### CSV till rätt katthem (0.6.062)
Importen accepterar kolumnen `katthem` (även `shelter` eller `ort`). Namn eller id matchas mot registrerade hem; Jönköping tolkas som Huskvarna. Admin kan bara importera till valt katthem och rader för andra kända hem hoppas över. Global superadmin kan välja att fördela en gemensam CSV mellan flera hem. Saknat eller okänt katthem kräver ett uttryckligt val eller Hoppa över; import kan inte starta med olösta rader.

Förhandsgranskning och slutlig import gör samma behörighets- och radkontroll. Varje hem sparas atomiskt i sin egen databas, men hela flerhemsimporten är inte en gemensam transaktion. Delresultat och fel visas per hem; återförsök hoppar över befintliga konton utan nya inbjudningar. Samma nya e-postadress flera gånger använder första importbara raden. Inga konton kopplas mellan hem automatiskt. Manuell grönmarkering kräver fortsatt genomförd checklista. Importens förhandsvisning returnerar aldrig lösenord.

### Onboardingguider (0.6.093)
Två PDF-guider finns för introduktion och gemensam genomgång: [Onboarding för volontärer](output/pdf/onboarding-volontarer-0.6.093.pdf) och [Onboarding för volontärer och admin](output/pdf/onboarding-volontarer-och-admin-0.6.093.pdf). De beskriver bokning, profil, rutiner, checklista, grönmarkering och överlämning. Den utökade guiden beskriver även bemanning, samordnare, import per katthem och administrativa ansvarsområden. Funktioner i 0.6.062 behöver vara driftsatta för att synas på den publicerade sidan.

### Automatiska pass per katthem (0.6.063)
Admin och SA väljer **Bemanning → Skapa och planera pass → Automatiska pass för katthemmet**. Socialiseringsgruppen kan stängas av: söndagens 16–18 och 18–20 blir ordinarie eftermiddags- och kvällspass, med bokningar och tider kvar. Endast framtida ordinarie, automatiska söndagspass med förväntat namn ändras. Historik, påbörjade pass och egna namnändringar bevaras.

Automatisk volontärsträff kan stängas av separat. Framtida automatiska träffar (även flyttade) ställs in och nygenerering stoppas. Bokningar bevaras och ordinarie ändringsnotifieringar köas. Inställda bokade tillfällen är synliga för berörda och admin; obokade avstängda träffar döljs i schemat. Vid återaktivering återupplivas inte redan inställda träffar: boka om dem separat vid behov. Öppet hus, manuella händelser och andra katthem påverkas inte. Inställningarna lagras i varje hems SQLite och har revisionsskydd.

### Gemensamma profiler och antal per katthem (0.6.064)
Volontärer med explicit tilldelad åtkomst har en ordinarie gemensam profil. Admin i valt hem öppnar **Volontärer → Visa profil → Gemensamma profiluppgifter** för att redigera kontaktuppgifter, födelsedatum, utbildning, volontärspåse, styrelseroll, uppdrag och kontaktansvar. Revisionsskydd gäller den ordinarie profilen. Endast SA får ändra administratörers namn/e-post; volontärer får bara ändra egna grunduppgifter och kan inte skriva över redan sparat födelsedatum. Samma e-post kopplar inte konton automatiskt. Gemensamma uppgifter ger ingen ny roll eller åtkomst. Lokala inställningar och anteckningar redigeras separat. Äldre lokala avvikelser i gemensamma fält ersätts av ordinarie profil vid läsning.

Volontärsidan visar antal aktiva volontärkonton (inklusive administratörer) per tillgängligt katthem. Explicit tilldelade personer räknas i varje hem, men implicit SA-åtkomst räknas inte som volontärmedlemskap i andra hem. Inaktiva, pausade, avslutade och flyttade konton utesluts. Den allmänna kontaktlistan visar inte privata födelsedatum eller övriga profilfält.

Samordnarguiden finns som [PDF: onboarding för samordnare](output/pdf/onboarding-samordnare-0.6.093.pdf). Den beskriver rollens gränser, bemanning, bokning och avbokning åt andra, återkommande bokningar, kontaktvägar och första genomgången med admin. Om ordinarie hemmets profil har gallrats men ett annat engagemang finns kvar används en kvarvarande tilldelad profil för gemensamma kontaktfält, utan att återställa den gallrade profilen. Namn/e-post ändras då med hjälp av superadmin; grundläggande profilredigering av dessa två fält spärras tills identiteten hanteras.

### Separat introduktionsstatus och automatisk praktisk introduktion
`engagement.introduction_completed` betyder att checklista, praktisk introduktion och självständigt godkännande är klara. Ej gröna volontärer visas med Introduktion genomförd. Filtret i volontärlistan visar personer med helt färdig introduktion, färre än tio grönmeriterande arbetspass och ingen grönmarkering.

Praktisk introduktion markeras serverstyrt efter tre bokade arbetspass som avslutats efter introduktionens start. Event och volontärsträffar, inställda och avbokade pass räknas inte; närvaromodulen påverkar inte räkningen. Slutligt godkännande och checklista ändras inte automatiskt. Uppdateringen använder revisionskontroll. Manuell avmarkering startar en ny trepassperiod (`practical_auto_after`), och en begärd ny introduktionsavstämning överrids inte.

Grönregeln är oförändrad: importerad/manuell erfarenhetsmarkering plus klar checklista ger grönstatus även under tio pass. Utan den markeringen krävs tio grönmeriterande arbetspass och klar checklista. Introduktionsgodkännande ensamt ger aldrig grönstatus.

### Adminnotis efter tredje introduktionspasset
När tre bokade arbetspass har avslutats och praktiken är markerad visas volontären i `introduction_pending`, även med ofullständig checklista (`awaiting_practical_review`). Alla admins och SA i aktuellt katthem ser samma notis på startsidan/administrationen. Den anger tre genomförda arbetspass, checklistestatus och rutinbekräftelse och öppnar introduktionsgranskningen. En post per volontär beräknas från aktuell status, så uppdateringar och flera admins skapar inga dubbletter. Notisen ligger kvar tills slutligt godkännande eller paus/inaktivering/avslut. Det är en portalnotis, inte ett mejlutskick. Volontärer och samordnare utan adminroll får inte andra personers notiser.

### Antal per introduktionsstatus
Adminöversikten Aktiva volontärer per katthem visar tre separata grupper: grönmarkerade, intro pågår och intro genomförd utan grönmarkering. De summerar till antalet aktiva volontärer och samordnare. Admin, styrelse och SA visas separat som en gemensam grupp, där en person med flera roller räknas en gång. Båda grupperna summerar till totalt antal aktiva konton i hemmet. Pausade, inaktiva, avslutade, pensionerade flyttkonton och implicit global SA-åtkomst räknas inte. En person med uttrycklig åtkomst i båda hemmen räknas i respektive hem. Detaljerade statusantal lämnas bara för hem där läsaren är admin/SA. Översiktens totaler påverkas inte av sökning eller listfilter; filtret Introduktion genomförd visar bara personer med färdig introduktion, färre än tio grönmeriterande arbetspass och ingen grönmarkering.

Statusöversikten använder ett kompakt kort per katthem, tydligt totalantal och tre neutrala statusfält med färgpunkter. Förklaringen är hopfällbar under Så räknas antalen. Kort och statusfält anpassas till mobilbredd.

### Radera felaktiga konton
Kontoåtgärder samlas i en fällbar meny på profilen. Radera konto kräver inskriven e-postadress och kontrolleras på servern. Admin hanterar volontärer/samordnare, SA även styrelse/admin. Eget konto skyddas. Profil, introduktionssvar och bokningar gallras omedelbart, historiska bemanningstal anonymiseras. Närvarouppgifter tas bort. Konton med kopplingar till flera katthem spärras för direkt radering för att skydda fortsatt åtkomst; hantera åtkomst och engagemang först. Radering kan inte ångras via portalen.

### Självregistrering via delningslänk
Admin och SA kan under Volontärer skapa, ersätta och stänga en registreringslänk/QR-kod för valt katthem. `/registrera` länkas inte från inloggningen och är märkt noindex. Slumpmässig 256-bitars nyckel finns i länkfragmentet och skickas som header; URL-fragmentet rensas efter inläsning. Länken kan spridas vidare och utgör inget närvarobevis. Nyckeln krävs både för formulärinformation och inskickning. Servern kontrollerar fält, e-post, Messenger och datum, begränsar anrop och tillåter aldrig roll/grönmarkering från registreringen. Registrering kräver konfigurerat e-postutskick. Namn/e-post är obligatoriska; telefon, Messenger och födelsedatum är valfria som under Mitt konto. Befintlig e-post får ett neutralt svar och ändras inte. Anmälan sparas som väntande. Admin eller SA öppnar **Volontärer → Granska volontäranmälningar** i det valda katthemmet och godkänner eller tar bort anmälan. Först efter godkännandet skapas kontot, välkomstmejlet köas och volontären får tillgång till introduktionschecklistan efter inloggning. Godkända konton får ett slumpmässigt startlösenord och ordinarie introduktionsregler. Funktionen är portalbaserad.

### Manuella namn på pass
Admin och SA kan skriva en enkel namnrad (högst 500 tecken) under Hantera pass → Namn utan konto. Texten visas separat i det inloggade schemat samt på visningssidan när namnvisning är aktiv. Varje namn separerat med komma eller semikolon räknas i passets bemanning, rekommenderat antal och deltagartak. Personerna saknar grönstatus och räknas inte som myndiga för andra. De skapar inga konton, kontobokningar, incheckningar eller personliga genomförda pass. Rensa genom att spara tom rad. Samtidiga ändringar skyddas med kontroll av föregående text. Inställda pass visar inte namnanteckningen. Använd förnamn för visningssidan.

### Ändra serien av volontärsträffar
Bemanning → Skapa och planera pass → Automatiska pass för katthemmet kan ändra titel, beskrivning, månadens första–fjärde valda veckodag och klockslag för alla framtida aktiva automatiska volontärsträffar. Användaren bekräftar omfattningen. Befintliga pass-ID, deltagare och extra information bevaras; inställda, påbörjade och historiska tillfällen lämnas kvar. Även flyttade automatiska träffar omfattas. Bokningsöverlapp stoppar ändringen atomiskt. Bokade personer får ordinarie ändringsmejl när e-post är konfigurerad. Kommande nygenerering följer samma regel. Återkommande extra arbetspass skapas via Skapa extra / återkommande pass med veckovis intervall, slutdatum och förhandsgranskning; varje sådant tillfälle redigeras separat.

Rättelse: manuella namn visas även på veckoschemats passkort i både vecko- och listvy för inloggade volontärer, samordnare, admin och SA. Uppgiften visas separat från riktiga bokningar och påverkar inga antal.

### Kompakt Hantera pass
Passfönstret visar först datum/tid, bemanning och bokade personer samt enkel bokning. Manuella namn, rutiner/passinformation, återkommande bokning och administrativa passåtgärder är hopfällda vid öppning. Extra information markeras på avsnittets rubrik. Kalenderlänk, Stäng och egen avbokning ligger längst ned. Behörigheter, bekräftelser och avbokningsregler är oförändrade. Fönstret och bokningsraden anpassas till mobil.

### Kompakta volontärskort och profiler
Listkorten visar namn, roll, katthem, status och genomförda pass. Styrelsens kontaktansvar och kopplade katthem behålls synliga. Kontaktuppgifter, utbildning, volontärspåse, uppdrag och administrativa åtgärder finns i profilen. Sökning sker fortsatt även i dolda kortuppgifter. Profilen visar kontaktuppgifter och aktivitetsuppgifter överst och hopfällda avsnitt för introduktion, uppdrag, engagemang och kontoåtgärder. Samtliga tidigare fält och behörighetskontroller behålls. Senaste inloggning är inte närvaro och saknad närvarobekräftelse betyder inte frånvaro.

I denna uppdatering ändras framtida aktiva automatiska volontärsträffar en gång till 15:30–16:30 i respektive katthem. Datum, deltagare och information bevaras; inställda och påbörjade tillfällen lämnas kvar. Nya träffar får samma tid. Senare adminändringar sparas och skrivs inte över vid omstart. Den uttryckligen begärda engångsflytten behåller deltagarna även om deras andra pass överlappar; senare serieändringar har överlappskontroll.

Manuella namn som senare ersätts av en kontobokning behöver tas bort manuellt för att inte dubbelräknas. Systemet försöker inte identifiera eller grönmarkera någon utifrån namntexten. På startsidan visas manuella namn under passinformationen i Här behövs du.


Filtret **Intro pågår** visar aktiva volontärer och samordnare med pågående introduktion. Formulären använder samma fältavstånd och gruppindelning som profilformuläret.

### Radera inställda pass från schemat (0.6.074)
Admin och SA öppnar det inställda passet och väljer **Ändra, ställ in eller radera passet → Radera från schemat**. Bekräftelsen förklarar att tillfället tas ur schema och bokningslistor, medan bokningar och historik sparas. Åtgärden fungerar även för passerade inställda pass. Aktiva pass måste först ställas in.

Tekniskt sparas `archived_at` på tillfället, utan att radera bokningar eller ursprungsmarkörer. Det förhindrar återgenerering av ordinarie pass och automatiska volontärsträffar. Arkiverade tillfällen döljs i portalens schema, Mina bokningar och visningsskärmen och kan inte bokas om via den vanliga passredigeringen. Ingen återställningsknapp finns på sidan. För gemensamma event krävs SA eller admin i samtliga deltagande hem; åtgärden gäller alla dessa hem och kontrollerar eventets revision. Eventansvar ensam räcker inte. Åtgärderna loggas utan privata fält.

### Nya registreringar på startsidan (0.6.075)
Startsidan visar **Nya volontäranmälningar (antal)** för admin och SA när valt katthem har väntande självregistreringar. Knappen öppnar samma granskning som under Volontärer. Notisen är separat från introduktionsgodkännanden och döljs när inga anmälningar återstår. Antalet följer även startsidans bakgrundsuppdatering. Godkännande och borttagning uppdaterar översikten direkt. Endast antal skickas i de administrativa schema- och tillståndssvaren; inga väntande personuppgifter skickas till volontärer eller samordnare. Granskningens behörighet kontrolleras fortsatt på servern.

### Ångra inställt pass
Admin och SA öppnar det inställda passet → Ändra, ställ in eller radera passet → Ångra inställt pass. Efter bekräftelse återaktiveras framtida tillfället på samma tid, med samma pass-ID, bokningar, information och manuella namn. Bokningsöverlapp kräver bekräftelse och åldersregler kontrolleras. Utskick köas som Bokningsbart igen till bokade aktiva konton med vanlig e-post; manuella namn och .local-konton meddelas separat. Avslutade eller arkiverade pass kan inte återaktiveras med detta val.

### Katthemsval vid nyregistrering
Registreringslänk och QR-kod kan visas för valfritt hem där användaren är admin/SA. Vid skapande väljs vilka hem länken erbjuder. Enbart ett hem ger fast formulär; flera hem ger ett obligatoriskt val av ett hem. Inskickad anmälan lagras och granskas i valt hem, utan att ge åtkomst till övriga hem. Servern kontrollerar länkscope och adminbehörighet; URL-manipulation får inte lägga till andra hem. Äldre länkar fortsätter gälla enbart sitt ursprungliga hem. Valen sparas vid rotation av länken, som gör tidigare QR-koder ogiltiga.

### Kattbilder på startsidan (0.6.080)
Varje katthem kan ha högst fem egna bilder i startsidans bildruta. Admin och SA hanterar dem under **Systeminställningar → Utseende och trivsel → Kattbilder på startsidan → Hantera kattbilder**. Namn och bildtext är valfria och kan ändras separat. JPEG, PNG och WebP upp till 15 MB anpassas i webbläsaren till exakt 1200 pixlars bredd med proportionerna kvar, JPEG utan originalets metadata och högst 350 kB. Mindre bilder förstoras. Originalets bildinnehåll behålls i den anpassade filen för att fokus ska kunna ändras utan ny uppladdning. Servern verifierar format, storlek och femgräns i en skrivtransaktion. Bilderna hämtas via autentiserad och katthemsavgränsad åtkomst.

Bildfiler lagras under respektive hems datamapp i `slideshow`, med slumpade filnamn och en separat metadatapost. Ta bort bild tar bort både posten och den verkliga bildfilen. Ofullständiga uppladdningar utan post städas vid start. De ordinarie säkerhetskopiorna inkluderar bilderna; redan skapade kopior behåller bilden tills kopiornas lagringstid går ut. Inga bilder levereras som stora data-URL:er i schemats bakgrundsuppdatering.

Bildspelet växlar var åttonde sekund, har paus/start och pilar, och stannar vid tangentbordsfokus, muspekare eller dold flik. Reducerad rörelse startar pausat. En bild ger inget automatiskt bildspel; inga bilder ger en neutral platshållare. Den tidigare genererade kattbilden används inte längre på startsidan.

### Tydliga volontärfilter och introduktionssteg (0.6.080)
Inloggning skapad betyder nu konto med aktivt engagemang där introduktionen ännu inte är påbörjad. Enbart senaste inloggning räknas inte som introduktionsstart. En markerad checklistpunkt, bekräftade rutiner, bokat/genomfört introduktionspass eller registrerat praktiskt/administrativt introduktionssteg räknas som start. Pågår, Genomförd utan grönmarkering och Grönmarkerad är separata steg, med grönstatus först i prioriteringen. Administratörer och styrelse samt inaktiva, pausade, avslutade och flyttade konton ingår inte i dessa fyra steg. Översikten räknar samma fyra grupper.

Roll- och utbildningsfilter kan överlappa stegen och har förklarande hjälptext. Aktiv inloggning är ett separat kontoattribut, medan Pausade och Avslutade följer engagemanget. Saknar inloggningskonto avser profiler utan kopplat konto och utesluter administrativ styrelse; registreringsanmälningar granskas separat. Sökning kombineras med filtret och visar antal träffar.

### Bekräftad myndig närvaro vid enstaka bokning
Vid ADULT_REQUIRED får admin och SA uttryckligen intyga myndig närvaro för den aktuella personens engångsbokning. Servern avvisar flaggan från volontär och samordnare. Godkännandet lagras atomiskt med bokningen i booking_age_overrides (ansvarig lokal admin, tidpunkt och passets datum/tider) och visas i portalens ändringshistorik. Det gör ingen person myndig för andra och gäller inte andra bokningar eller återkommande serier. Ändrat datum eller klockslag gör godkännandet ogiltigt vid ny kontroll. Övriga kvoter, överlapp, deltagartak och aktiva engagemang kontrolleras som vanligt.

Bekräftat myndig: Admin/SA kan via Visa volontärprofil bekräfta att en person fyllt 18 utan att spara födelsedatum. Endast SA får ändra admin-/styrelse-/SA-profiler. Bekräftelsen loggas med ansvarig och tid, delas med tilldelade katthem och gäller från bekräftelsedagen i svensk tid även för gemensamma event. Registrerat födelsedatum har alltid företräde. Vanliga profiländringar ändrar aldrig bekräftelsen. Volontärer och samordnare kan inte bekräfta själva. Vid borttagning behålls bokningar; kontrollera åldersvarningarna och eventens deltagare.

Dölj födelsedag: Volontären väljer själv `Dölj min födelsedag i portalen` under Mitt konto → Min profil. Valet delas mellan tilldelade katthem och utesluter födelsedagen från födelsedagslistorna, även i adminvyn. Admin/SA kan visa födelsedatum i profilkortet genom knappen `Visa födelsedatum`; det är dolt varje gång kortet öppnas och kan döljas igen. Vanlig profilredigering bevarar valet. Ålderskontrollen använder fortsatt sparat födelsedatum, oberoende av visningsvalet. Datumet skickas inte i andra volontärers kontaktlistor.

### Rättad driftpaketering (0.6.082)

Myndighetsmodulen ingår nu i Dockerbygget. Vid nya lokala servermoduler behöver både Dockerfilens COPY-lista och .dockerignore uppdateras. Ett regressionstest kontrollerar att alla lokala importberoenden från portal.mjs och server.mjs finns med i driftsättningspaketet.

### Födelsedatum avgör om myndigbekräftelse behövs (0.6.083)
Profilen visar att personen är myndig när ett giltigt födelsedatum visar minst 18 år idag, beräknat i svensk tid. Ingen separat fråga eller knapp för myndigbekräftelse visas då. Under 18 visas att personen inte är myndig, utan möjlighet att bekräfta motsatsen. Endast när ett giltigt datum saknas visas den befintliga adminbekräftelsen. Texten beskriver om personen är myndig; ordet myndighet används inte för personens ålder. Passens åldersregel räknas fortsatt på passets datum och ändras inte.

### Personliga kompletteringspåminnelser (0.6.084)
Startsidan och veckoschemat visar en personlig ruta för volontärer och samordnare när födelsedatum saknas (valfritt), introduktionssteg återstår eller aktuella rutiner inte bekräftats. Rutan länkar till Mitt konto, checklistan, kontaktpersoner och rutiner. När checklistan och praktisk introduktion är klara anges väntan på admin utan krav på att fylla i igen. Status följer inloggad person och valt katthem, uppdateras efter sparande och döljs när inget återstår. Rutan kan inte avfärdas och visas inte för admin eller superadmin. Ingen extern pushnotis eller e-post skickas. Manualen beskriver beteendet.

Förklaringen betonar att födelsedatum används för att möjliggöra för dem som inte fyllt 18 år att arbeta på katthemmen tillsammans med en myndig person. Födelsedatumets syfte förklaras vid Min profil, i kompletteringspåminnelsen och i manualens avsnitt om bokning under 18: åldern beräknas på passets datum, minderåriga behöver en myndig person bokad på samma pass och uppgiften används även för att avgöra vem som räknas som myndigt sällskap. Födelsedatum är fortsatt frivilligt; befintliga bokningsregler ändras inte.

### Tillfälliga rutinpåminnelser

Admin/SA kan under Bemanning → Skapa och planera pass → Tillfälliga påminnelser skapa flera samtidiga påminnelser per katthem, med rubrik, instruktion, giltighetsperiod inklusive slutdatum och passtyp (morgon före 12, eftermiddag 12–18, kväll från 18). De kompletterar ordinarie rutiner och påverkar inte rutinbekräftelse eller introduktion. Dagens påminnelser visas på startsidan och under Praktisk information. Berörda arbetspass visar dem synligt ovanför den infällda rutindelen. Event och inställda pass visar dem inte. Påminnelser är inte en medicineringsjournal; ordination och dokumentation hanteras enligt medicinlistan på katthemmet. Utgångna poster döljs automatiskt i dessa ytor och kan redigeras/tas bort i administrationen. Samordnare och volontärer har läsbehörighet. Ändringar skyddas med revisionskontroll och loggas utan instruktionstext.

### Checklistgodkännande och hjälp per punkt (0.6.086)
Admin och superadmin kan via volontärprofilens Visa introduktionschecklista markera eller avmarkera genomgångna punkter, inklusive Markera hela checklistan som genomgången. Genomgången bekräftas innan Spara godkända punkter. Servern kontrollerar roll, valt katthem, mallrevision och tidigare kryss för att förhindra att parallella ändringar skrivs över. Åtgärden loggas i administrationsloggen. Detta godkänner inte automatiskt självständig bokning, praktisk introduktion eller aktuella rutiner och ändrar inte kravet på tio arbetspass för automatisk grönmarkering. Checklistan gäller fortsatt per katthem.
Varje punkt har en separat utfällbar hjälpruta. Standardpunkterna har vägledning och nya egna punkter får en allmän hänvisning tills en lokal text anges. Admin och SA redigerar hjälptext (högst 2000 tecken) i checklistemallen. Befintliga mallar får standardhjälp utan att kryss nollställs; sparade lokala hjälptexter bevaras. Hjälp visas som text, aldrig HTML. Öppna hjälprutor behålls när egna kryss sparas. Manualen är uppdaterad.

### Fokuspunkt och bildbredd

Admin/SA väljer fokus vid uppladdning och på befintliga kattbilder. Klicka på motivets viktigaste del i originalvyn, använd piltangenter (Skift ger större steg) eller justera Fokus vågrätt/lodrätt. Förhandsvisningen visar samma format 3:2 som startsidans bildruta. Centrera fokus återställer mitten. Spara bildinställningar sparar text och fokus. X/Y lagras som validerade procenttal 0–100 per bild, med mitten som standard för äldre bilder. Bildspelet applicerar respektive bilds fokus även vid automatisk/manuell växling. Nya bilder har 1200 px bredd; äldre filer skrivs inte om. Bildrutan och redigeraren anpassas till mobil.

### Automatisk rensning av passhistorik

Lokal passhistorik och gemensamma event anonymiseras efter **tolv kalendermånader från varje tillfälles sluttid**, räknat i Europe/Stockholm. Skottdagen 29 februari löper ut 28 februari följande år. En beständig dygnsmarkering ger högst en lyckad körning per svenskt kalenderdygn och databas; underhåll kontrolleras varje minut och körs även vid start efter driftstopp. Körningar sker atomiskt med återförsök vid fel.

Pass och bokningsrader, fritext, manuella namn, eventansvariga och tillhörande notifieringsdata tas bort; endast anonym månadsstatistik med typ, passantal, inställda pass och anmälda personer sparas. Anmälda är bokningar/manuella namn, inte incheckad eller arbetad tid. Summor för genomförda pass, grönmeriter, senaste aktivitet och nödvändiga introduktionsantal sparas separat per konto utan koppling till de borttagna passen. En ny introduktion använder nya startgränser. Event/träffar räknas för aktivitet men aldrig för grönmarkering. Summeringarna följer gallring vid avslut och fungerar vid flytt mellan hem. Manuella namn skapar inga personmeriter.

Systeminställningar → Katthem och säkerhet → Passhistorik och anonym statistik visar senaste körning och lokal månadsstatistik. SA ser även central statistik för gemensamma event. Inga nya tidsgränser för närvaromodulen införs. Befintliga säkerhetskopior (ordinarie rotation) och redan nedladdade exporter ändras inte retroaktivt; en återställd databas omfattas av nästa körning. Detaljerad historik äldre än tidsgränsen kan inte återställas i appen.

### Klickbara kategorier i volontäröversikten

Admin/SA kan klicka på Intro ej påbörjad, Intro pågår, Intro genomförd eller Grönmarkerade för att öppna volontärlistan med samma kategori. Även totalen aktiva, Volontärer och samordnare samt Admin, styrelse och SA öppnar motsvarande aktiva urval. Rätt katthem väljs först; detaljerade kategorier kan bara öppnas där användaren har adminåtkomst. Söktext rensas och vyn fokuserar listans rubrik. Filtrets värde och hjälptext visar urvalet. Knappar fungerar även med tangentbord. Välj Alla för att återställa filtret. Vanliga befintliga filter behåller sina regler.

Volontärlistans sökning och filter har en egen responsiv layout: två lika breda kolumner på större skärmar, en kolumn upp till 700 px. Långa filtertexter får inte pressa ihop sökfält eller rubriker. På mobil använder fälten minst 16 px text för att undvika automatisk inmatningszoom i Safari.

### Tillfälligt godkännande per checklistpunkt

Admin/SA kan via volontärprofilens introduktionschecklista godkänna en okryssad punkt tillfälligt, exempelvis när saneringsgenomgång återstår. Bekräftelse krävs och en valfri anteckning kan anges. Undantaget ligger separat från `checklist_progress`, visas tydligt för volontär och administratör och räknas för introduktion och grönmarkering tills det återkallas. Övriga krav (arbetspass, praktik, rutinbekräftelse och slutligt godkännande) behålls. Ett tillfälligt godkännande är aldrig ett påstående om att momentet är genomfört.

Återkallelse görs per punkt och kan dra tillbaka grönstatus och möjlighet till nya egna bokningar om punkten fortfarande är okryssad. Befintliga bokningar avbokas inte. Faktiska kryss ligger kvar. Godkännanden har ansvarig, tid och anteckning; administrationsloggen innehåller punkt-id och handling utan anteckningstext. Servern kontrollerar adminbehörighet, konto, katthem, checklistrevision och godkännanderevision. Volontär/samordnare kan inte skapa eller återkalla undantag. Nya introduktioner, flytt, borttagna punkter och kontogallring rensar undantagen. Nya mallpunkter får inga undantag automatiskt.

### Kattakademin – utbildningspilot

Kattakademin är ett eget menyval under Information. I första etappen har aktiva styrelsemedlemmar, SA och särskilt tilldelade **Beta-testare** tillgång. Vanlig adminbehörighet eller samordnarroll öppnar inte piloten automatiskt. Både meny och server-API kontrollerar åtkomsten.

Styrelsen och SA tilldelar kategorin under Volontärer → Visa profil → Kattakademin → Beta-testare. Endast SA ändrar admin-/SA-konton. Beta-testare ger inga nya administrativa rättigheter och kan filtreras i volontärlistan. När kategorin tas bort försvinner pilotåtkomsten; utbildningshistoriken behålls.

Pilotkursen **Kattens kroppsspråk**, kursversion 1, innehåller sex korta avsnitt och samtliga sex kunskapsfrågor från underlaget. Varje avsnitt och frågans återkoppling har klickbara källor. Referensernas kontrolltid och typ visas. Inga externa fotografier eller filmer är kopierade. Tre AI-genererade illustrationer visar öron/ögon, svans/kroppshållning och respektfullt avstånd. De är märkta, har alternativtext och förklarande bildtext samt visas obeskurna och responsivt. Bilderna är 1200 px breda JPEG-filer och levereras via behörighetskontrollerat bild-API. Källkontroll är inte detsamma som lokal sakkunniggranskning: kursen är märkt pilot tills verksamheten har granskat den. Se [källgenomgången](docs/kattakademi-kallgenomgang.md).

Avsnittet Svans och kroppshållning förklarar riskerna med att klappa eller klia en katt på magen, vanliga försvarsreaktioner och tryggare bemötande. Bildtexten och kunskapsfrågans återkoppling är också förtydligade. Kursen behåller version 1 och samma fråge-ID:n och korrekta svarsindex för att bevara tidigare genomföranden. Källa: [Cats Protection – Understanding tummy tickling](https://www.cats.org.uk/cats-blog/aint-misbehaving-tummy-tickling).

Framsteg sparas vid kursstart, markerat avsnitt, valt svar och avslut. Sex rätt och alla sex lästa avsnitt krävs för genomförd kurs. Obegränsade försök, serverbedömda svar och revisionskontroll skyddar mot felaktigt avslut och samtidiga ändringar. Påbörjade och genomförda utbildningar med kursversion och datum syns under Mitt konto och i adminprofilen. Utbildning ger inga passmeriter, ingen automatisk grönmarkering och ersätter inte introduktionschecklistan.

Pilotens tilldelningar och utbildningshistorik gäller valt katthem och lagras i dess SQLite-databas (`academy_beta`, `academy_progress`), och följer befintlig säkerhetskopiering och kontogallring. De kopieras inte automatiskt till ett annat katthem. Nya kurser kan läggas till i det versionshanterade kursregistret `academy-content.mjs`; en separat kursredigerare ingår ännu inte. API: GET `/api/academy`, PATCH `/api/academy/courses/:id` (egen progression), PUT `/api/academy/beta/:user_id` (behörig tilldelning). Beta-ändringar registreras i ändringsloggen.

### Utbildningsöversikt för admin och SA

Menyns administrationsdel innehåller **Utbildningsöversikt**, även för admins som inte själva har tillgång till utbildningspiloten. Själva Kattakademin och bilderna behåller sin tidigare behörighetskontroll. Översikten gäller valt katthem och vald utbildnings aktuella kursversion. GET `/api/academy/report?course=body-language` kontrollerar admin-/SA-behörighet på servern och lämnar inte ut enskilda svar eller facit.

Klickbara rutor visar Har tillgång, Inte påbörjat, Pågår, Genomförd och Andel genomförda. De tre utbildningsstegen är separata; påbörjat totalt = pågår + genomförd. Nämnaren är personer som **nu** kan öppna kursen, inklusive styrelse och SA. Tidigare deltagare utan åtkomst visas separat och ingår inte i procenten. Kontogallrade personer räknas inte. Pausat engagemang kan behålla aktiv inloggning och utbildningsåtkomst enligt pilotens befintliga regler.

Översikten hämtas på nytt varje gång menyvalet öppnas. Personlistorna kan sorteras på namn, avsnitt, besvarade frågor och datum samt sökas på namn/roll. Listorna visar lästa avsnitt, antal besvarade frågor, kursversion, startdatum, senaste utbildningsändring och genomförandedatum samt en knapp till profilen. Ett urval visar pågående utbildningar utan sparad ändring under minst 30 dagar; detta säger ingenting om personens aktivitet på katthemmet och skickar inga automatiska påminnelser. Genomföranden visas per svensk kalendermånad för de senaste sex månaderna, inklusive tidigare deltagare i aktuell kursversion. Repetition räknas inte som nytt genomförande. Äldre kursversioner visas som separat historik. Försökshistorik, statistik över första svaret, lästid och topplistor ingår inte.

### Ställa in ett enskilt öppet hus

Admin och SA kan öppna ett kommande Öppet hus → Ändra, ställ in eller radera passet → Ställ in. Ångra inställt pass återaktiverar samma tillfälle med bibehållna bokningar och manuella namn. Det fasta datumet/tiden kan inte redigeras. Inställt tillfälle återskapas inte av automatiken, och andra månaders öppet hus eller volontärsträffen påverkas inte. Befintliga ändringsutskick används för bokade konton när e-post är aktiverad.

### Rymligare datormeny (0.6.095)
Vid fönsterbredder från 851 px är både menyspalten och den fasta sidomenyn 270 px breda. Den tidigare smalare varianten på 195 px för mindre datorfönster har tagits bort så att långa menyval får plats. Rubrikdelen har mer luft kring logotyp och portalnamn; menygrupper, mellanrum och knappar har tätare vertikal placering. Mobilens brytpunkt, menyknapp och avstånd behålls. Vid låg höjd går menylistan fortsatt att rulla. Manualen är uppdaterad.

### Föreningsgräns och föreningsinformation (0.6.095)
Katthemmens register har nu organization_id med en föreningstabell. Befintliga katthem migreras till Värnamo och Huskvarnas gemensamma förening utan att deras konton eller behörigheter ändras. Vid skapande av nya katthem krävs antingen organization_id för en befintlig förening eller organization_name för en ny; inget tyst standardval görs. Föreningstillhörighet är fast efter skapande i detta gränssnitt.
Icke-global åtkomst nekas över föreningsgränsen även om en felaktig grant finns. Tilldelad åtkomst, profildelning, flyttar och gemensamma händelser får inte koppla ihop olika föreningar. Gemensam volontärlista filtreras servervägen efter vald förening och kräver fortsatt adminbehörighet per hem. Namn och antal från andra föreningar ingår inte för en vanlig admin. Övergripande SA kan växla till samtliga katthem; lokala superadminroller får inte denna globala åtkomst. Publika katthemsnamn på inloggningssidan är inte volontäruppgifter. Plattformens gemensamma uppdateringsnyheter kan fortsatt visas i alla hem; lokala nyheter förblir lokala. För separata föreningar används separata konton; samma e-post kopplar inte ihop profiler automatiskt.
Praktisk information visar Vår förening. Texten om filialen i Huskvarna och gemensam styrelse visas bara för ursprungsföreningen. Andra föreningar får sin egen föreningspresentation. Uppdatera manualen även vid framtida ändringar av gränsen.
Övergripande SA:s tekniska åtkomstkonto i en annan förening kopierar inte privata profilfält eller styrelseuppdrag från ursprungsföreningen. Kontots namn och inloggningsidentitet används fortsatt för administration och loggning.

### Snabbare veckobyte (0.6.097)
Veckopilarna och Idag uppdaterar kalenderdelen direkt med redan hämtade pass. Meny och sidram behålls. En avgränsad GET /api/schedule?compact=week&start=…&end=… uppdaterar vald vecka i bakgrunden utan volontärregister, profiler och statistik för alla katthem. Behörighetskontroller, lokala och gemensamma händelser samt bokningskontroller gäller fortsatt. Ordinarie periodiska uppdateringar behålls.
Svar från tidigare veckor, andra konton/katthem och före en mutation får inte skriva över det aktuella schemat. Pågående formulär och dialoger skyddas. Fokus och scrollposition bevaras. En statusrad visar hämtning och fel; okända tomma dagar visar Hämtar pass tills hämtningen är klar. Uppdatera nu gör ett nytt försök vid fel. Manualen är uppdaterad.

### Bokningsbekräftelser, profilval, kritiska påminnelser och flerincheckning (0.6.098)
Bokningar som görs åt någon annan köar bekräftelse i samma transaktion som bokningen. Återkommande bokningar sammanfattas i ett mejl med nya pass. Gemensamma händelser använder en beständig kö i portalregistret och idempotent överlämning till mottagarens ordinarie hems befintliga mejlkö. Misslyckade utskick återförsöks; .local och olösta .invalid-alias skickas inte. Mottagaradressen hämtas från det ordinarie kontot vid leverans. Kön visar mejl som väntar även när e-post inte är konfigurerad. Inga mejl skickas av en lokal förhandsgranskning. Bekräftelsen innehåller tider, katthem och länk, aldrig dörrkod eller andra deltagares uppgifter.
email_reminders i volontärprofilen har standard true och delas inom samma förening. Den egna profilen har en kryssruta för 24-timmarspåminnelserna. Avval läses också från ordinarie profil när ett pass är bokat i ett annat tilldelat hem. Avval stoppar inte bokningsbekräftelser, ändringsutskick eller lösenordsmejl. Messenger-fältet i egen profil visar prefixet https://m.me/; användarnamn normaliseras servervägen till en validerad Messenger-länk och befintliga hela länkar stöds.
Tillfälliga rutinpåminnelser har en uttrycklig critical-flagga som admin/SA kan välja. Den ger röd bakgrund och märkning Viktigt, även i passdialogen. Gamla påminnelser är vanliga tills de ändras. Medicinlistan på plats gäller fortfarande.
Visningsskärmens passdialog har flerval med tomma kryssrutor. Servern verifierar alla val mot aktuell lista och samma pass och sparar hela gruppen atomärt. Högst 50 personer per bekräftelse; dubbletter skapar inte flera incheckningar. En gammal, manipulerad, annan-hems eller inaktiv bokning gör att inget i gruppen sparas. Samma enhetslås, daggräns, frivillighet och gallring som för enstaka incheckning gäller. Manualen är uppdaterad.
Messenger-prefixet visas även i registreringsformuläret för nya volontärer. Fullständiga länkar stöds fortsatt där.

### Gemensam grafisk profil
Kattakademins utbildningsvy, statistik, administrativa paneler, formulär och dialoger använder portalens färger och kantstilar. Visningsschemat använder samma ton för kort och dialoger. Bemanningsvarningar och andra statusfärger behåller sin betydelse. Volontäranmälan använder registreringslänkens grafiska profil och logotyp. En länk till ett enda katthem använder det hemmets profil.

## Manual och praktisk information

Praktisk information följer arbetsgången: Inför och under passet, Kom igång som volontär, Kontakt och hjälp, Träffar och gemenskap, Manual samt Om vår förening. Aktuell träfftid hämtas alltid från schemat. Rutiner som ska läsbekräftas, introduktionschecklistan och städuppgifterna på passen är separata delar.

Manualen är indelad efter arbetsuppgift med ämnesknappar och sökning över både rubriker och instruktioner. Sökningen visar endast grupper med träffar. Befintlig rollfiltrering gäller även i den grupperade manualen; administrativa instruktioner visas enligt användarens behörighet. Registrerings- och CSV-guiden finns under Administrera volontärer.

Överlappande manualavsnitt om introduktion, profil/födelsedag, schemanavigering och sökhjälp har slagits samman. Den tidigare blandningen av bokningsmejl, Messenger, påminnelseval och incheckning har delats i ämnen där de hör hemma. Ingen bokningsregel eller behörighet ändras av omstruktureringen.

Messenger-fälten i Min profil, Redigera profil och Gemensamma profiluppgifter visar samma prefix (https://m.me/). Ett Messenger-användarnamn räcker; en fullständig giltig länk fungerar också. Nyregistreringen accepterar samma inmatning. Befintliga länkar bevaras och tomt fält tar bort uppgiften.

### Socialiseringsgruppens slutdatum och undantag

Admin/SA kan under Automatiska pass för katthemmet ange ett inkluderande slutdatum och datumundantag. På undantagsdatum och efter slutdatum blir automatiska söndagspass 16–18 och 18–20 vanliga eftermiddags- och kvällspass. Pass-ID, tider, bokningar, manuella namn och extra information behålls. Påbörjade/historiska tillfällen, inställda pass, flyttade automatiska pass och egna namnändringar lämnas orörda. Nygenerering följer samma datumregler. Ändringar revisionskontrolleras och ordinarie ändringsnotifieringar köas. Tomt slutdatum innebär ingen slutgräns.

För ursprungliga Huskvarna i föreningen Värnamo och Huskvarna förbereds en engångsändring vid nästa appstart: vanliga pass den 20 december 2026, sista socialiseringspassen den 27 december 2026 och därefter vanliga pass. Värnamo och andra katthem påverkas inte. Ändringen körs bara en gång och skriver inte över senare administratörsändringar.

### Stående introduktionstillfälle i Huskvarna

I ursprungliga Huskvarna skapas en separat kalenderhändelse **Introduktion för nya volontärer**, andra onsdagen varje månad kl. **18.30–19.30**. Kalendern fylls löpande för innevarande och kommande elva månader; redan påbörjade tillfällen skapas inte. Kvällspasset 18–20 och dess bokningar lämnas kvar. Värnamo och andra katthem påverkas inte. Informationen finns även under Praktisk information → Kom igång som volontär.

Varje tillfälle kan hanteras som en lokal händelse, med bokningar och manuella namn. Det finns inget deltagartak; standardbehovet är en deltagare och kan ändras av admin för tillfället. Tillfället ger aktivitet men inga praktiska introduktionspass eller grönmarkeringsmeriter. Kalenderposten är inte en automatiskt skickad inbjudan och godkänner inte introduktionen. Ansvarig stämmer av deltagandet.

Ursprungsdatum lagras i `volunteer_introduction_origins`, så flyttade, inställda eller arkiverade tillfällen inte återskapas vid omstart. Ett exakt matchande befintligt tillfälle återanvänds. Bokningar bevaras vid redigering enligt vanliga regler. Vid historikgallring kan passkopplingen nollställas utan att ursprunget eller personuppgifter behöver lagras där.

## Avbokningar och bemanningsuppmaning

Admin och SA ser Avbokningar – uppföljning under Volontärer och antal i profilkortet. Siffran 5(2) betyder fem egna avbokningar och två sena avbokningar via behörig ansvarig mindre än 24 timmar före passets start. Övriga avbokningar åt någon annan redovisas separat. Ordinarie rättigheter för admin, samordnare och eventansvariga gäller. Statistiken gäller valt hem och rullande tolv månader, omfattar även gemensamma event i deltagarens bokningshem och börjar registreras vid installation av funktionen. Äldre avbokningar återskapas inte. Inställda pass och efterhandsrättelser räknas inte. Ingen automatisk behörighetsändring sker.

Avbokningsregistrering och borttagning sparas i samma transaktion. Endast personnyckel, katthem, tid och kategori lagras, utan orsak eller medicinska uppgifter. Poster gallras efter tolv månader och vid profilgallring. Adminstatistik skickas inte till volontärer eller samordnare.

Efter avbokning av ett lokalt pass som börjar inom sju dygn och lämnar en bokad eller manuellt angiven person kvar visas en uppmaning med kopierbar Messenger-text. Ingen automatisk sändning sker. Befintlig spärr för sista myndiga deltagaren när personer under 18 är bokade gäller fortfarande. Även gemensamma event visar uppmaningen när en deltagare blir kvar inom sju dygn.


### Aktivitetsgrupp, intresseanmälan och statistik

Admin/SA hittar **Aktiviteter och intresse** och **Statistik** i menyn. Aktivitetskonton är separata från volontärer: `/aktiviteter` ger endast tilldelade händelser och valda moduler. Modulkatalogen `communityModules` i `community.mjs` är utökningspunkten; nya delar kräver en egen behörighetskontrollerad API-rutt och UI. Det går inte att ge godtycklig åtkomst till ordinarie portaldata. Kattakademin är tills vidare spärrad för externa aktivitetskonton. Den kan inte tilldelas som modul, och äldre sparade modultilldelningar ger ingen åtkomst till kurser, bilder eller framsteg. Historiska framsteg behålls. Styrelsen, SA och utsedda Beta-testare använder den ordinarie volontärinloggningen för pilotåtkomst. Dörrkod och vardagsverksamhet lämnas aldrig ut genom detta API. Automatiska interna introduktions- och volontärsträffar filtreras bort från aktivitetsgruppens händelselista.

Admin tilldelar namn/e-post och omfattning (hem eller en händelse). Händelseinbjudningar kan delas som länk/QR. Befintliga volontäradresser får inte logga in denna väg. Sexsiffrig engångskod skickas via hemmets e-postinställningar, gäller högst 15 minuter, högst fem försök, kan bara användas en gång; separat HttpOnly-session varar åtta timmar. Återkallad åtkomst släcker sessionerna. Stängd inbjudan hindrar nya tilldelningar men tar inte bort befintliga. Externa deltagare räknas mot eventets deltagartak, aldrig som grönmarkerade eller som myndiga för andra. Ändringar serialiseras vid gatewayen för att skydda deltagartaket mellan lokala och centrala databaser.

`/intresse#token=…` är en annan sida än nyregistreringen. Namn, telefon, e-post och födelseår samlas för två planerade introduktionstillfällen i valt hem, efter verifiering av e-post. Deadline visas i formulär och bekräftelse. Efter två tillfällen krävs aktiv bekräftelse inom sju dagar för högst två ytterligare tillfällen. Efter de två sista raderas uppgifterna; borttagningslänken raderar tidigare. Om servern är stoppad sker fysisk gallring när den startar igen. Intresseuppgifter, väntande engångskoder och aktivitetssessioner tas bort ur backupkopior. Introduktion måste finnas i hemmets introduktionsschema. Automatisk påminnelse skickas inom dygnet före träffen med återförsök vid senare underhåll; admin kan också skicka individuella mejl till valda anmälda. E-post kräver fungerande konfiguration. Inget konto skapas av intresseanmälan.

I Statistik går det att sortera på varje kolumn genom att klicka på rubriken. Ett nytt klick vänder sorteringsordningen. Sökning och sortering kan kombineras.

Statistik visar profilens summerade passerade pass (inklusive bevarade/manuella meriter), nuvarande bokningar och avbokningar under senaste tolv månaderna. Bokningsregistreringar loggas vid lyckade nya bokningar (även åt andra och återkommande), behålls i tolv månader och börjar vid införandet; äldre borttagna bokningshändelser kan inte återskapas. Avbokning tar inte bort registreringen och återbokning räknas igen. Flytt/omvandling av befintliga bokningar loggas inte som nya bokningar. Bokade nu avser kvarvarande bokningar. Passerade bokningar betyder inte bekräftad närvaro. Avbokning via ansvarig omfattar admin/samordnare/eventansvarig; underlaget kan inte återskapa avbokningar före registreringens start. Endast admin/SA får läsa statistiken.


### Gemensamt gränssnitt

`public/style.css` är bas för den inloggade portalen, nyregistreringen, intresseanmälan och aktivitetsgruppen. `public/theme.js` validerar och applicerar samma katthemspalett för huvudappen och publika formulär. Grundtemat är grönt; föreningens sparade färger (inklusive Djurens Vänners blå) används per katthem. `community.css` innehåller enbart avgränsad modul-layout och använder basens färgvariabler, kontroll- och panelradier. Inga globala modulregler får ändra huvudappens layout.

Aktivitetsadministration och statistik monteras inne i huvudappens sidram via `mountCommunity`, med ordinarie meny, aktiv markering och gemensam katthemsväljare. Direktadresserna `/community-admin` och `/statistik` laddar huvudappen och visar vanlig inloggning när session saknas. Publika aktivitetskonton har fortfarande sin separata, begränsade sida och får aldrig huvudappens privata data. Visningsschemat behåller större text för väggskärm men följer samma sparade färgtema. Mobilformulär undviker automatisk inzoomning och tabeller rullas inom sin egen yta.


### Kortlänkar

Admin/SA skapar kortlänkar under Aktiviteter och intresse → Kortlänkar. Portalens egna aktiva länkar till `/intresse`, `/aktiviteter`, `/r`/`/registrera`, `/s`/`/visning` och personliga kalenderprenumerationer stöds. Externa URL:er, andra katthems länkar och tillfälliga inchecknings- eller lösenordslänkar avvisas. Den vanliga aktivitetsinloggningen kan också kortas; den kräver fortfarande tilldelat konto och engångskod. Visningsschemats enhetsbindning gäller även när en kortlänk används.

`short-links.mjs` sparar en referens till originalets token, katthem och typ. Varje omdirigering kontrollerar att originalet fortfarande är aktivt och oförändrat. `/l/<slumpkod>` använder 32 slumpbyte i URL-säker kodning, utan klickspårning. Svar är 302 med relativa Location-adresser, `no-store` och `no-referrer`. Kortlänkar kan stängas separat; originalet påverkas inte. Byter man originalet blir gamla kortlänkar oanvändbara. Upprepad skapning för samma aktiva original återanvänder koden och uppdaterar dess namn.


### Samordnarens aktivitetsvy och kortlänksknappar (0.6.106)

Samordnare hittar **Aktiviteter** i den gemensamma menyn. API-svaret innehåller aktiviteter och aktivitetspersonernas namn, utan intresseanmälningar, konto-/modulbehörigheter eller privata kontaktfält. Befintligt eventansvar styr hantering: en samordnare som tilldelats ett gemensamt event kan avboka aktivitetspersoner på det eventet och skapa inbjudningar och kortlänkar för det. Andra aktiviteter kan visas och öppnas med ordinarie bokningsrättigheter. Intresseanmälningar, konton, tilldelningar och statistik är fortsatt admin/SA-funktioner.

**Kopiera länk** kopierar den befintliga originallänken oförändrad, inklusive parametrar och nyckeln efter `#`. Ingen länk skapas, roteras eller återkallas vid kopiering. Om webbläsaren blockerar urklipp visas adressen markerad för manuell kopiering.

**Skapa kortlänk** finns direkt vid delningslänkar, nyregistrering, nyskapad visningslänk och den privata kalenderprenumerationen. `public/short-links.js` delar knapp, kopiering och felhantering mellan vyerna. `/api/portal/short-links` kontrollerar hem, roll, eventansvar respektive kalenderägare på servern. Bara ägaren kan korta sin kalenderlänk; privata kalenderkortlänkar visas inte i andra administratörers listor. Kalenderkortlänkar slutar på `.ics` och använder en HTTP-omdirigering till den ursprungliga prenumerationen.

Kortlänkens kod har samma slumpstorlek som tidigare. Nycklar till visnings- och kalenderlänkar lagras krypterat med Node.js etablerade AES-256-GCM-implementation och en separat fil, `DATA_DIR/short-link-secret.key` (0600). Filen följer med fullständiga säkerhetskopior och måste följa med vid återställning. Förlust av filen ger ett läsfel; dekryptering skapar aldrig en ersättningsnyckel. Ursprunglig återkallelse, webbläsarlås, enhetsgodkännande och närvarokontroller gäller efter omdirigeringen. Kortlänken registrerar eller godkänner ingen webbläsare.


### Val och varaktighet för intresseanmälans länk (0.6.106)

Admin/SA väljer vilka katthem/föreningar som ska erbjudas i intresselänken, med samma behörighetsgräns som övriga länkformulär: bara hem där personen är admin/SA kan väljas vid sparande. Valen sparas i `interest_link_settings`. Befintliga länkar utan sådana inställningar erbjuder ägarhemmet och övriga hem i samma förening. Fristående föreningar kan läggas till uttryckligen av en administratör med behörighet i de valda hemmen.

Vid flera alternativ måste besökaren aktivt välja innan kontaktfälten och nästa träff visas. Föreningsnamn följer med alternativen. Valet kontrolleras på servern, låses till verifieringskoden och styr träff, raderingstid, e-postavsändare och vilket hems admin som ser anmälan. Att byta hem i formuläret behåller kontaktfälten men kräver ny bekräftelse av den visade lagringstiden. Saknas en planerad introduktion visas det tydligt och anmälan kan inte skickas tills ett tillfälle finns.

Delningslänken är frikopplad från träffarnas datum och från deltagaruppgifternas gallring. Den fortsätter visa nästa tillfälle utan att få en ny adress, även via kortlänk. **Skapa intresselänk** återanvänder en aktiv länk. **Byt länk och spara valen** ersätter adressen och ändrar vilka alternativ som erbjuds; gamla adresser, kortlänkar och väntande verifieringskoder slutar fungera. **Stäng länken** stänger för nya anmälningar. Redan bekräftade anmälningar påverkas inte av länkbytet och följer sin sparade tillfällesplan och raderingstid.

### Registreringskod för visningsdator
Visningslänkar och kortlänkarnas destinationer anger uttryckligen katthemmet med `shelter`. Äldre länkar utan denna parameter fortsätter använda nyckelns registrerade katthem. Om skärmen visar Huskvarna på Värnamos dator är det fel hems visningslänk: byt bokmärket till Värnamos länk innan datorn godkänns. Att ändra katthemsnamnet i adressen flyttar inte en länk eller ett godkännande mellan hemmen.

Skärmen visar katthemmets namn och återstående giltighetstid. Koden gäller tio minuter och ersätts automatiskt när den gått ut, även när en vilande flik öppnas igen. Vid anslutningsfel döljs den gamla koden och hämtningen försöker igen. SA väljer samma katthem i administrationen och skriver av den aktuella koden. Samma sparade visningslänk kan användas för att registrera webbläsaren igen.

### Flera beständiga visningsdatorer
Varje godkänd webbläsare har en egen identitet, ett valfritt namn och separat återkallelse i SA:s datorlista. Godkännandet sparas i portalens databas och en HttpOnly-cookie med Max-Age och Expires på ett år; giltigheten förnyas vid användning. Vanlig omstart av datorn, webbläsaren eller portalservern kräver inget nytt godkännande. Använd samma vanliga webbläsarprofil och bokmärke. Privat läge, rensade webbplatsdata eller en återställd säkerhetskopia kräver däremot nytt godkännande. En kopierad länk ger inte en annan dator dess godkännande.

## Fullständiga säkerhetskopior via Gmail och Google Drive (0.6.106)

SA öppnar Systeminställningar → Säkerhetskopiering → Hämta status. **Ladda ner återställningsnyckel** och förvara filen separat, exempelvis i föreningens lösenordshanterare. Välj en befintlig aktiverad Gmail-koppling, bekräfta att nyckeln sparats och aktivera backup-utskicket. Det är ett gemensamt utskick för hela portalen, inte ett utskick per katthem. Endast SA har dessa rättigheter. Inställningen är avstängd från början och CSV-utskick påverkas inte.

Varje ny lokal verifierad kopia paketeras tillsammans med programkoden, publika resurser, package-lock.json och ATERSTALLNING.txt. Paketet krypteras med Node.js AES-256-GCM och en separat slumpmässig 256-bitars återställningsnyckel. Nyckeln `DATA_DIR/backup-mail.key` skickas aldrig och undantas från säkerhetskopior. ZIP-nedladdningen via SA innehåller också programkod och guide, men är inte krypterad. Alla katthemsdatabaser, bilder, krypterade e-postinställningar och deras vanliga nyckelfiler ingår. Tillfälliga uppgifter gallras som tidigare. Domän/TLS, serverns miljövariabler och externa Drive-jobb sätts upp separat vid återställning.

Krypterade paket delas i högst 8 MiB stora bilagor, med en `.parts.json`-kontrollista och `recovery.txt`. Varje del har en kontrollsumma. Delar som Gmail har accepterat skickas inte igen vid ett normalt återförsök; ett avbrott precis efter SMTP-acceptans kan ge en identisk dubblett. En oföränderlig utskickskopia och delstatus finns i `DATA_DIR/backup-delivery` tills hela paketet skickats. Denna mapp tas inte med i nya säkerhetskopior. Misslyckat utskick försöks igen tidigast efter en timme; statusen visar senaste kompletta utskick, fel och delprogress. Samma kopia skickas inte igen efter omstart. Utskick och nyckelhantering måste aktiveras på nytt efter återställning, så gamla leveranser inte återuppstår.

**Google Drive:** befintligt CSV-jobb behöver kompletteras för de nya filtyperna. [docs/google-drive/full-backup.gs](docs/google-drive/full-backup.gs) är ett separat tillägg för det befintliga Backup-projektet. Behåll CSV-jobbet, lägg till filen och en tidsutlösare för `saveTassportalenFullBackups` (exempelvis varje timme). Rotmappen pekar på den tidigare verifierade backupmappen; kontrollera ID vid installation i annan förening. Jobbet skapar Fullständiga säkerhetskopior och en undermapp per paket, kontrollerar avsändaren, delarnas storlek och kontrollsummor, och återanvänder identiska filer vid omkörning. `COMPLETE.json` skrivs först när alla delar kontrollerats. När alla delar i paketet har verifierats får dess mejltrådar Gmail-etiketten SparadPåDrive och de kontrollerade backupmeddelandena markeras som lästa. Tidigare delmejl tas med när sista delen kommer. Ofullständiga eller felaktiga paket markeras inte som färdigsparade. Gmail-etiketten gäller tråden; läsmarkeringen gäller de kontrollerade meddelandena. Etiketten skapas om den saknas, och etiketterade trådar kontrolleras även fortsättningsvis eftersom fler delar kan anlända i samma tråd. Det är inte bevis på en genomförd provåterställning. Ingen extern Drive-anslutning eller utlösare skapas automatiskt av portaluppdateringen.

**Återställning:** spara alla delbilagor och kontrollistan i samma skyddade mapp. Döp om recovery.txt till backup-recovery.mjs. Kör med Node.js 24+: `node backup-recovery.mjs KOPIA.parts.json tassportalen-aterstallningsnyckel.key aterstalld.zip`. Befintlig utfil skrivs aldrig över. Saknade/skadade delar eller fel nyckel stoppar körningen. Packa upp ZIP och följ ATERSTALLNING.txt: kör `npm ci --omit=dev` i en separat kopia av portal-source, verifiera med `node backups.mjs verify /uppackad-kopia`, återställ med `node backups.mjs restore /uppackad-kopia /ny/tom/datamapp`. Provstarta isolerat med blockerade utgående nätverksanslutningar innan drift flyttas, eftersom vanliga e-postinställningar följer med. Varken kontroll av en kopia eller återställningshjälpen startar driftportalen automatiskt.

### Samma aktivitetslänk för volontärer och aktivitetsgruppen
En aktiv händelseinbjudan kan delas till båda grupperna. Länkens aktivitet visas med datum och beskrivning. Befintliga volontärer väljer Logga in med volontärkonto och kommer automatiskt tillbaka till samma inbjudan, även efter ett obligatoriskt lösenordsbyte. Redan inloggade volontärer får Boka min plats/Avboka min plats direkt. Bokningen sparas i det ordinarie bokningsregistret och följer vanliga regler för introduktion, ålder, kapacitet, överlapp och avbokning. Den syns i Mina bokningar och profilens ordinarie passunderlag; event ger aktivitet men inte grönmeriter. Gemensamma event kan bokas för ett deltagande katthem som volontären tillhör. Inbjudan ger inga nya konto- eller katthemsbehörigheter och skapar inget aktivitetskonto för volontären. Externa deltagare behåller engångskoden och sin separata aktivitetsbokning. Stängda eller bytta länkar slutar fungera för båda grupperna.

### Notis vid avbokning av sista grönmarkerade
En lyckad avbokning av den sista grönmarkerade inom exakt fem dygn före start skapar en beständig bemanningsnotis. Den visas på startsidan och under Bemanning för admins i berört katthem; gemensamma event visas i respektive deltagande hem. Notisen innehåller passets uppgifter men ingen avbokande persons identitet. Den skapas i samma transaktion som avbokningen och skapas inte vid misslyckad avbokning, kvarvarande grönmarkerad eller längre tidsfrist. Notisen släcks när en grönmarkerad bokar, eller när passet ställs in, raderas, flyttas eller börjar. Befintliga brister importeras inte som sena avbokningar. Uppdatering sker vid nästa hämtning, normalt inom 30 sekunder på aktiv startsida eller administrationsvy utan pågående redigering. Notisen är gemensam och går inte att dölja för enstaka läsare. Ingen e-post eller Messenger-sändning läggs till. Vanliga avbokningsspärrar gäller.

### CSV-import av intresseanmälningar
Admin/SA väljer katthem i Aktiviteter och intresse. UTF-8-filer med komma eller semikolon och rubrikerna `namn;telefon;e-post` samt valfri `födelseår` förhandsgranskas före import. Vanliga svenska/engelska rubrikvarianter och extra oanvända kolumner stöds. Alla rader valideras innan någon sparas, högst 500 personer. Befintlig e-post i hemmets intresselista, upprepningar i filen och redan registrerade volontärkonton hoppas över. Importen ändrar inte befintliga poster. Bekräftelse krävs att personerna uttryckt intresse och informerats om gallringen. Alla nya poster får en plan med två introduktionstillfällen. Därefter krävs aktivt fortsatt intresse inom sju dagar för högst två ytterligare tillfällen. Efter de sista två gallras uppgifterna utan fler förlängningar. Om träffen ändrats efter förhandsgranskning krävs ny granskning. Inget konto eller direkt bekräftelsemejl skapas; samma automatiska påminnelser och manuella mejlfunktion som för andra intresseanmälningar används. Endast importantal loggas i adminhistoriken. Importerade personuppgifter undantas från säkerhetskopior enligt befintlig gallringsmodell.


### Bekräfta träfftiden vid intresseanmälan
Bekräftelsemejlet efter verifierad e-post innehåller en personlig länk till träffens datum, tid och katthem. Personen behöver kryssa i **Jag kommer den här tiden** och spara. Att läsa mejlet eller öppna länken räknas inte som ett svar. Admin/SA ser **Väntar på svar** eller **Tiden bekräftad** i intresselistan. Detta är ett besked inför träffen, inte en närvaroregistrering.

Påminnelsen inom dygnet före träffen och manuella mejl till valda intresseanmälda innehåller samma personliga länk. Den ger också möjlighet att avanmäla sig med en separat bekräftelsekryssruta; anmälan och kontaktuppgifterna raderas då. Mejlen skiljer på Kan inte denna tid, som behåller intresset, och Ta bort min intresseanmälan, som raderar direkt och kontakt med föreningen via ordinarie kontaktvägar om tiden inte passar. Intressemejl med föreningens svaradress kan besvaras; andra automatiska mejl kan vara no-reply. Importerade och befintliga anmälningar kan få länken via manuellt utskick; importen skickar fortfarande inget direktmejl.

Tidsbekräftelsen gäller exakt den visade träfftiden. En ändrad tid kräver ett nytt mejl och nytt svar; gamla länkar kan inte bekräfta en ändrad tid. Tidigare bekräftelse visas då inte som aktuell. Bekräftelselänkar ger inte volontärinloggning och visar inga kontaktuppgifter. De slutar fungera vid avanmälan, gallring eller när träffen är slut. Inget automatiskt utskick till befintliga anmälningar görs enbart för att programmet uppdateras.


### Första intressemejlet och svaradress
Första mejlet använder ämnet **[Katthem] – Intresseanmälan**, välkomnar personen och visar den faktiska introduktionstidens datum och klockslag. För Djurens vänner Värnamos katthem sätts `Reply-To: varnamo@djurensvanner.se` på första intressemejlet, introduktionspåminnelsen och manuella utskick till intresselistan. Avsändarkontot i Gmail är oförändrat. Mottagarens Svara går till föreningen. Dessa mejl får en svarbar kontakttext i stället för no-reply-texten. Andra föreningar och övriga mejl behåller sina tidigare regler. Samma svaradress stöds av eventuell Resend-reservväg.

Mejlsvar är för frågor och kontakt om en annan tid. De läses av föreningen och ändrar inte portalens bekräftelsestatus automatiskt. Bekräfta eller avanmäl via den personliga länken; den gäller tills den bokade träffen slutar, även när träffen redan har börjat. Vid ändrad träfftid behövs fortfarande ett nytt utskick och nytt svar.


### Katthemsval och förhandsgranskning av intresseimport
Välj **Katthem för import** direkt vid CSV-filen. Valet styr vilket hem personerna anmäls till, dubblettkontrollen och nästa introduktionsträff. Förhandsgranskningen visar både katthem och träff innan importen bekräftas. Det påverkar inte vilket hem som visas i resten av portalen. Vanliga adminbehörigheter gäller även för importens väljare.

CSV-filen kan granskas även om valt hem saknar en kommande introduktionsträff. Då visas filens rader och en tydlig förklaring, men inget sparas och ingen importknapp visas. Välj rätt hem eller planera en introduktion och förhandsgranska igen. Byte av katthem eller fil rensar tidigare förhandsgranskning. Import kräver fortfarande en aktuell kommande träff och bekräftad lagringstid.

Importen visar laddning, lyckad granskning och filfel direkt vid importknappen. Resultatet rullas fram automatiskt. Om knappen tidigare verkade overksam kan feltexten ha legat längst ned i portalvyn. Ingen import görs enbart genom att förhandsgranska.

Födelseår är valfritt vid CSV-import av intresseanmälda: kolumnen kan utelämnas eller lämnas tom. Saknade värden sparas som NULL och visas som Ej angivet. Ett angivet födelseår valideras fortfarande som ett rimligt fyrsiffrigt årtal. Ålder används inte för att gissa födelseår; en extra ålder-kolumn ignoreras. Namn och giltig e-post krävs fortsatt. Tom telefon tillåts endast efter uttryckligt godkännande vid importen. Den publika intresseanmälans krav ändras inte. Befintliga intresseanmälningar och deras länkar, svar och gallringstider bevaras vid databasuppdateringen.

När nya importposter saknar telefonnummer eller födelseår visas vilka fält och radnummer det gäller. Vid import ställs frågan om det är okej att fortsätta utan uppgifterna. Avbryt sparar inget. Godkännandet kontrolleras även på servern, för exakt den fil och det katthem som importeras. Saknade uppgifter på överhoppade dubbletter kräver inget nytt godkännande. Saknat namn eller ogiltig/saknad e-post behöver rättas innan importen kan göras.


### Välj mottagare och mejltyp i intresselistan
Under Aktiviteter och intresse kan admin/SA kryssa i enskilda personer eller använda **Välj alla**. Antalet valda visas och knappen är avstängd tills minst en person valts. Urvalet gäller intresselistan i det katthem som visas, inte alla hem.

Välj **Standardinbjudan till introduktion** för portalens färdiga välkomsttext med personens namn, den egna bokade träffens tid, personlig bekräftelse- och avanmälningslänk, kontaktväg och gallringstid. **Visa standardmejlet** visar mallen med platshållare. Välj **Skriv eget mejl** för egna obligatoriska ämnes- och meddelandefält; systemet lägger fortfarande till träfftid, personlig länk och gallringstid. Före utskick bekräftas mejltyp, katthem och antal mottagare. Varje person får ett eget mejl. Ingen adresslista delas mellan mottagarna. Länkens bekräftelsestatus och befintliga svaradresser gäller som tidigare.


## Kattakademin: socialisering
**Socialisering – trygg kontakt på kattens villkor**, kursversion 1, omfattar åtta avsnitt och tio frågor, cirka 15–20 minuter. Kursen behandlar individens trygghet, förberedelser, signaler, små steg, belöningar och lek, frivillig beröring, kattungars förutsättningar och konkret överlämning. Kattens kroppsspråk rekommenderas som förkunskap. De två befintliga AI-illustrationerna om avstånd och ansiktsuttryck återanvänds med anpassad alternativtext och bildtext.

Varje avsnitt och varje frågas återkoppling länkar till stödjande källor. Se [källgenomgång för socialisering](docs/kattakademi-socialisering-kallgenomgang.md). Materialet är källkontrollerat men fortfarande en pilot med lokal sakkunniggranskning kvar. Den ursprungliga kroppsspråkskursens id, version och framsteg är oförändrade. Kursstatus, profilhistorik och adminstatistik följs separat för varje kurs. Alla avsnitt och rätt på samtliga frågor krävs för genomförande. Avsnittsnummer och frågeantal i gränssnittet anpassas till vald kurs. Samma befintliga pilotåtkomst gäller; utbildningen ger inga extra passmeriter, grönmarkeringar eller praktiska behörigheter.

## Intresselistan: tydligare översikt och svarsräknare
Intresselistan samlas i en panel med träfftid, fyra räknare, utfällbar hjälptext och samlat mottagarval. Räknarna visar **Anmälda** (kvarvarande anmälningar), **Tiden bekräftad**, **Väntar på svar** och **Kan inte denna träff**. Bekräftade, väntande (inklusive väntan på fortsatt intresse) och namngivna svar Kan inte denna tid summerar till kvarvarande anmälningar. Kan inte denna träff omfattar enbart kvarvarande personer som är fortsatt intresserade. Avanmälda och raderade visas separat som anonym statistik. Endast kvarvarande personer kan visas med svarsfiltret. Listan och räknarna gäller valt katthem. Vid flera kommande träffar omfattar de kvarvarande anmälningar och ännu ej gallrade avanmälningar för dessa träffar. Uppdatera listan hämtar aktuella svar men rensar mottagarval och oskickad mejltext (bekräftelse visas om en text finns).

Vid avanmälan, via personlig svarslänk eller tidigare avbokningslänk, raderas personuppgifterna direkt som tidigare. Ett anonymt antal sparas per katthem och träff i `interest_declines`; inga namn, adresser eller personidentifierare sparas där. Samma redan borttagna anmälan kan inte räknas två gånger. En ny anmälan som därefter avbokas räknas som en ny avanmälan, så antalet är inte en räknare över unika personer. Antalet följer den sparade gallringstiden för de borttagna anmälningarna och undantas från säkerhetskopior. Tidigare raderade anmälningar kan inte återskapas. Ett vanligt mejlsvar registrerar inte automatiskt ja eller nej i portalen.

Samordnare kan skapa event via Aktiviteter → Skapa event, för ett eller flera hem inom föreningen där de är samordnare. Under Bjud in volontärer från väljer de hem; separat samordnarroll i varje inbjudet hem krävs inte. Valet publicerar eventet i valda hem och skickar inga automatiska inbjudningsmejl. Skaparen blir automatiskt eventansvarig. Andras event ger ingen automatisk hanteringsrätt. Admin/SA ändrar deltagande hem och tilldelar ytterligare ansvariga efter skapandet. Konton, intresseanmälningar och systeminställningar behåller sina behörighetsgränser.

Skapande och hantering av händelser är samlat under Aktiviteter och intresse för admin/SA och Aktiviteter för samordnare. Lokala händelser och event för flera katthem skapas här. Administration har inte längre en separat händelselista; Anslagstavlan behåller sin läs- och bokningsöversikt. Behörighetsreglerna för lokala händelser och gemensamma event är oförändrade.

## Menystruktur och arbetsflöden

- **Bemanning:** skapa och planera arbetspass, automatiskt schema, bokningsrekommendationer, tillfälliga påminnelser och export av schema.
- **Volontärer:** register, introduktion och godkännanden, uppföljning, CSV-import, massutskick, födelsedagar och behöriga volontärflyttar.
- **Anslagstavla:** läs och publicera lokala och gemensamma nyheter enligt din behörighet; kommande händelser kan öppnas och bokas.
- **Aktiviteter och intresse:** välj Händelser, Intresseanmälningar eller Externa aktivitetskonton. Delningslänkar och kortlänkar nås via Händelser och Intresseanmälningar. Samordnare har sin avgränsade aktivitetsvy.
- **Systeminställningar:** katthem och åtkomst, säkerhetskopiering, ändringshistorik, passhistorik, e-post, moduler, visningsskärm och utseende.
- **Mitt konto:** snabblänkar till Min profil, Min introduktionschecklista, Mina utbildningar (där tillgängligt) och Kontoinställningar.

## Intresseanmälan: två plus högst två tillfällen

Tillfällen räknas, inte närvaro eller antal genomförda introduktioner. `interest-retention.mjs` sparar en plan med två schemalagda introduktionstillfällen per anmälan och följer ett avgränsat tillstånd: initial → awaiting_extension → extended → raderad. Efter det första tillfället erbjuds det andra automatiskt. Efter det andra skickas ett mejl om fortsatt intresse. Svarstiden är exakt sju dygn efter andra tillfällets slut. Utan aktiv bekräftelse gallras personuppgifterna då. Bekräftelsen ger två ytterligare framtida tillfällen; radering sker vid det sista tillfällets slut och kan inte förlängas igen. Att läsa mejlet eller öppna länken ändrar inte status. Uttrycklig borttagning raderar direkt. Ett nytt volontärkonto avslutar intresseposten vid nästa underhåll.

Två kommande tillfällen krävs vid ny anmälan/import och vid förlängning. Inställda tillfällen räknas inte utan ersätts med nästa planerade tillfälle om det finns. Datumändring kräver nytt träffsvar. Saknas ersättare behålls den befintliga begränsade raderingstiden, inte en obegränsad väntelista. Start/omstart och misslyckat mejl flyttar inte svarstiden. Underhållet körs varje minut; gallring sker även vid ordinarie åtkomst. Återförsök använder samma logiska mejlnyckel. Kvarvarande gamla anmälningar migreras endast om två framtida tillfällen finns, och får då ny inbjudan med aktuell lagringsinformation. Utgångna/raderade poster återställs aldrig.

Kan inte denna tid är skilt från Ta bort min intresseanmälan. Admin/SA kan filtrera på bekräftad tid, väntar på svar, kan inte denna tid, väntar på fortsatt intresse och förlängt intresse. Mottagarval nollställs när filtret byts; Välj alla väljer enbart synliga rader och dolda rader kan inte skickas till av misstag. Anonyma tidigare avanmälningar går inte att återidentifiera. Intresseuppgifter och svarstokens följer inte med i säkerhetskopior.

Alla intressemejl använder samma steganpassade lagringstext: första inbjudan, nästa tillfälle, påminnelse och manuellt utskick visar aktuell lagringsmodell och mottagarens raderingsdatum. Förlängningsmejlet förklarar sju dagars svarstid; mejl efter aktiv förlängning anger att två sista tillfällen återstår och att ingen ytterligare förlängning ges. En träfftidslänk går ut vid träffens slut, medan själva anmälan kan finnas kvar enligt tillfällesplanen; mejlen skiljer på dessa tider. Standardförhandsgranskningen visar en platshållare för mottagarens personliga datum. Engångskodsmejlet anger högst 15 minuters lagring av de tillfälliga verifieringsuppgifterna.

### Lägg till och ta bort enstaka intressenter
Admin/SA väljer rätt katthem under Aktiviteter och intresse → Intresseanmälningar. Lägg till intressent kräver namn, giltig e-post och bekräftelse på att personen uttryckt intresse och informerats om lagringstiden. Telefon och födelseår är valfria men saknade uppgifter kräver uttryckligt godkännande, som vid CSV-import. Befintliga adresser och volontärkonton avvisas utan att något skrivs över. Två planerade tillfällen krävs och samma två-plus-två-regler används. Inget volontärkonto eller direktmejl skapas; inbjudan skickas via listans vanliga mejlfunktion.

Hantera → Ta bort intressent på respektive rad kräver bekräftelse och raderar kontaktuppgifter, lagringsplan och personliga svarslänkar direkt. Väntande intresseverifieringskoder för samma adress och hem tas också bort. Det påverkar inte andra hem, volontärkonton eller aktivitetskonton och räknas inte som personens eget nej-svar. Båda åtgärderna kräver admin/SA på servern och loggar enbart antal i administrationshistoriken, inte namn, e-post eller fritext.

### Registrera nej till aktuell träff med fortsatt intresse
Admin/SA kan under Intresseanmälningar → Hantera vid personen välja Kan inte denna träff – fortsatt intresserad, exempelvis efter ett telefon- eller mejlsvar. Personen finns kvar och kan filtreras på denna status. Återställ till väntar på svar rättar en felaktig markering. Om tiden tidigare bekräftats visas en bekräftelsefråga innan den tas bort. Ett senare personligt svar via den aktuella mejllänken kan ersätta markeringen.

Statusen gäller bara aktuell träff. När nästa planerade tillfälle tar över återställs svaret enligt ordinarie flöde. Statusändringen skickar inget mejl och ändrar inte lagringstid, tillfällesplan eller samtycke till förlängning. Väntan på fortsatt intresse kan inte kringgås med denna funktion. Servern kontrollerar adminåtkomst, rätt hem och att både träfftid och tidigare svar fortfarande är aktuella. Ändringen loggas med status utan namn eller kontaktuppgifter.

Den automatiska påminnelsen för aktuell introduktion hoppas över när personen har status Kan inte denna träff – fortsatt intresserad. Vid nästa planerade tillfälle återställs svaret och ordinarie inbjudan och påminnelse kan skickas igen.

Statusändringen uppdaterar listan och rensar mottagarval. Finns oskickad mejltext visas en fråga innan den rensas.

Intresselistan har kompakta rader med namn/födelseår, samlade kontaktuppgifter, separat tillfälle och svarsmärkning samt raderingsdatum utan sekunder. Hantera vid personen öppnar ett separat dialogfönster för statusändring och borttagning. Kontrollerna ligger utanför tabellens layout och gör därför inte raden högre när de öppnas. Stäng med Stäng, krysset eller Escape. Samtliga behörigheter, bekräftelser, filter, mottagarval och lagringstider är oförändrade.

Svarsrutorna i intresselistan är klickbara filter. API-fältet interest_totals.declined räknar bara kvarvarande declined_time-poster. interest_totals.withdrawn är den separata, anonyma avbokningsstatistiken; den ingår inte i listans fyra rutor. Därmed gäller confirmed + waiting + declined = registered. Väntar på svar omfattar även waiting_extension, både i räknaren och när rutan används som filter. Äldre borttagna personuppgifter återskapas inte. Att byta filter rensar mottagarval men bevarar mejlutkast.

## Version 1.0.000 och avsändare i sidfoten
Inloggningssidan och den inloggade huvudvyn har en gemensam sidfot på två rader: Tassportalen · En tjänst från Tassnavet, följt av Utvecklad av d81.se · Version 1.0.000. d81.se länkar till https://d81.se i en ny flik. Sidfoten radbryts vid behov på små skärmar. Det tidigare separata tackmeddelandet är borttaget för att undvika dubbla sidfötter.

Det synliga versionsnumret och package.json-fältet displayVersion är 1.0.000. Paketets tekniska version i package.json och package-lock.json är 1.0.0 för giltig SemVer. Versionsnumret som visas för användaren följer portalens format.

### Kopiera aktuell visningslänk
Admin och SA kan hämta samma aktuella visningslänk under Visningsskärm för schemat. Hämtningen roterar inte nyckeln och ändrar inte godkända datorer, revisioner eller säkerhetsinställningar. Nya länkar sparas krypterat i den befintliga länklagringen. Äldre länkar kan hämtas om de redan har sparats som kortlänk; annars måste hela originaladressen klistras in en gång från skärmens bokmärke. Servern verifierar att den tillhör valt hem och är aktuell innan den sparas. Kontrollsummor återskapas inte och ingen ny visningslänk genereras vid denna åtgärd.

### Kortare delningsadresser
Tidigare kortlänkar visades som `/l/` följt av en slumpmässig kod på 22 tecken (128 bitar). Dessa ersätts nu vid kopiering av läsbara adresser, med undantag för privata kalenderlänkar. Befintliga 43-teckensadresser fortsätter fungera. Ett beständigt alias till samma post skapas när länken hämtas eller listas; inga originalnycklar, godkända visningsdatorer eller giltighetstider ändras. Båda adresserna följer samma återkallelse och originalets behörigheter. Kalenderprenumerationer behåller ändelsen `.ics`.

### Delbart bemanningsschema för volontärer
Admin/SA kan hämta och kopiera samma bemanningslänk direkt i veckoschemat med **Dela bemanningsschema**, eller under Systeminställningar → Visningsskärm för schemat. Båda öppnar samma dialog och återanvänder den aktiva länken. Alla med länken kan läsa en minimerad översikt med tider, passnamn, antal bokade, bemanningsmål och grönmarkering som antal/status. Bokade namn visas enligt hemmens visningsschema: förnamn och minsta särskiljande del av efternamnet vid lika förnamn. Även manuella namn förkortas och märks manuellt. Gemensamma event använder samma minimerade namn som den vanliga visningssidan. Kontaktuppgifter, födelsedata, interna anteckningar och dörrkod lämnas inte ut. Inställda och arkiverade pass döljs på servern, även gemensamma event. Manuella namn räknas i antal men är aldrig grönmarkerade.

`/bemanning` visar kalenderveckor måndag–söndag med veckonummer och bläddring till fyra ytterligare veckor. Reglagen Vecka/Lista, Idag, Uppdatera nu och Alla pass/Behöver fler följer det vanliga veckoschemats struktur. Katthemmets sparade profilfärger används även här. Datorvyn har sju dagkolumner; mobilen har dagväljare och passkort för vald dag. Listvyn visar hela veckan även på mobil. Ny hämtning sker var 30:e sekund och efter återanslutning. Vid fel töms schemat så gammal bemanning inte presenteras som aktuell. Länken lagras krypterad i befintlig kortlänklagring och återanvänds tills den uttryckligen byts/stängs. Den är fristående från visningsskärmarnas nycklar, webbläsarlås och godkännanden. Bokning görs med vanligt konto i portalen.

### Dela en bestämd bemanningsvecka
I Dela bemanningsschema väljer admin/SA aktuell vecka, nästa vecka eller någon av de följande tre veckorna. Veckan som visas i det vanliga schemat är förvald om den finns i intervallet. Alternativet Aktuell vecka när länken öppnas ger den rullande grundlänken. Ett fast val lägger `week=ÅÅÅÅ-MM-DD` (måndagens datum) på samma kortlänk; omdirigeringen bevarar veckan. Valet roterar inga nycklar eller godkännanden. Servern verifierar datum och vecka. När veckan har passerat visas ett tydligt meddelande, utan att automatiskt visa en annan veckas bemanning; Idag öppnar den aktuella veckan.

### Bemanningsantal efter optimering
Bemanningsvyn använder samma färdigberäknade deltagarantal som det inloggade schemat. Konton, manuella namn och deltagare från aktivitetsgruppen räknas en gång vardera. Regressionstest täcker ett lokalt event med alla tre deltagartyper.

### Gemensam schemastil
`public/schedule-shared.css` delar passkortens grundform och valda reglage mellan inloggat schema och bemanningsvy. Båda använder mobil dagväljare upp till 850 px. Bemanningsvyn använder `PortalTheme.apply`, inklusive kontrastfärg på primärknappar; grönt betyder grönmarkerad volontär och full bemanning får neutrala kort så färgen inte förväxlas med egen bokning.

### Skonsam uppdatering av bemanningsvyn
Kalenderns DOM byggs bara om när data eller aktivt vy-/dag-/filterval ändras. Fokus på dagväljaren återställs utan rullning. Dolda flikar pausar periodiska anrop; synlig flik och återanslutning hämtar direkt. Vid fel töms schemat fortfarande omedelbart.

### Samlad hämtning av bokade namn
Bemanningsvyn hämtar kontonamn för samtliga synliga pass i en parameteriserad fråga med `json_each`, i stället för en fråga per pass. Ingen fråga görs för en tom vecka. Namnförkortning, ordning, manuella markeringar och hemavgränsning är oförändrade.

### Gemensam cache för statiska filer
`static-assets.mjs` ger publika JavaScript- och CSS-filer innehållsbaserad ETag och återvalidering (`public, no-cache`). En oförändrad fil ger 304; ändrad kod ger nytt innehåll. I produktion läses filerna en gång per serverprocess. HTML, tokens, schemadata och privata API-svar behåller `no-store`. Ingen lång cachetid införs på ofingeravtryckta adresser.

### Valfri kod laddas vid behov
`public/modules.js` laddar manualen (`public/manual.js`) först när manualavsnittet i Praktisk information öppnas. Den laddar aktivitets-/statistikmodulen först när dess inloggade vy öppnas. Publika intresse- och aktivitetssidor behåller direkt inläsning. Laddningar samordnas per modul och fel kan återförsökas. Manualens instruktioner uppdateras i `public/manual.js`; `portalManual()` i app.js är ingång och reservläge.


### Läsbara kortlänkar och närmaste sju dagar

Delade kortlänkar får beständiga läsbara adresser, exempelvis `/l/huskvarna-bemanning` och `/l/varnamo-intresse`. Vid namnkollision används ett löpnummer. En tidigare adress återanvänds aldrig efter stängning eller byte. Äldre alias på 22 tecken och ursprungliga koder fortsätter fungera. Privata kalenderprenumerationer behåller slumpmässiga alias. Originalets behörigheter, återkallelse och visningsdatorernas godkännande gäller fortfarande. Adressen omdirigerar till originalets skyddade länk.

I Dela bemanningsschema finns även **Närmaste 7 dagarna**. Länken använder `range=7days` och visar dagens datum i Stockholm till och med sex dagar framåt, även över månads- och årsskiften. Kalenderveckor och befintliga veckolänkar fungerar som tidigare. Val av både fast vecka och rullande period avvisas.
