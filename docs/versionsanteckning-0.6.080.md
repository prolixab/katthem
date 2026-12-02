# Versionsanteckning – 0.6.080

Startsidan kan visa katthemmets egna bilder med namn och bildtext. Varje katthem har ett separat bildspel med högst fem bilder. Admin och SA hanterar dem under Administration → Utseende och trivsel → Kattbilder på startsidan → Hantera kattbilder.

Bilder förminskas i webbläsaren till högst 1200 pixlar och 350 kB. Flera bilder växlar var åttonde sekund med paus/start och pilar. Reducerad rörelse ger pausad start. Vid tomt bildspel visas en neutral platshållare i stället för den genererade kattbilden. Borttagning raderar metadataposten och bildfilen på servern. Äldre säkerhetskopior kan innehålla bilden tills kopiorna löper ut. Dockerpaketering, manual och README är uppdaterade.

Volontärlistans introduktionsfilter och översiktsantal följer nu fyra separata steg: konto med ej påbörjad introduktion, pågående introduktion, färdig introduktion utan grönmarkering och grönmarkerad volontär. Admin, styrelse och SA samt inaktiva/pausade/avslutade konton räknas inte i dessa steg. Enbart en inloggning räknas inte som introduktionsstart. Checklistaktivitet, rutinbekräftelse eller introduktionspass/steg räknas som start. Roll-, utbildnings- och kontofilter har förklarande text och träffantal, och pausade och avslutade kan filtreras separat.

Verifiering: 173 testfall kontrollerade. I sista fullständiga körningen passerade 172 direkt; ett äldre test behövde skilja på migrerade konton med redan registrerade introduktionssteg och nya konton utan introduktionsstart. Det testet passerade vid riktad omkörning. Kontrollerna omfattar även introduktionsfiltrens ömsesidiga uteslutning, roller, pauser, genomförd introduktion med fler än tio pass utan grönmarkering och överensstämmelse mellan listor och översiktsantal. Bildhanteringens gräns på fem bilder, isolering, fysisk filradering och rollback är testade. Uppladdning, paus, bläddring och 390-pixlars mobilvy har kontrollerats utan konsolfel.

## Utkast till uppdateringsnyhet

Rubrik: Uppdatering 0.6.080 – katthemmets egna bilder

Startsidan kan nu visa ett eget bildspel för varje katthem, med upp till fem kattbilder och valfria namn och bildtexter. Admin och superadmin hanterar bilderna under Administration → Utseende och trivsel. Det går att pausa och bläddra själv. Borttagna bilder raderas även från serverns bildmapp. Volontärfiltren skiljer nu tydligt mellan ej påbörjad, pågående och genomförd introduktion samt grönmarkerade. Manualen är uppdaterad.

Publicera en gång för alla katthem efter lyckad push med autentiserad driftåtkomst. Sluttid är verklig pushtid plus exakt 72 timmar. Ingen pushtid har fastställts.
