// Versioned pilot content. References support learning; no external media is copied.
export const academySources={
 handling:{title:'AAFP/ISFM: Cat Friendly Veterinary Interaction Guidelines (2022)',url:'https://doi.org/10.1177/1098612X221128760',type:'Veterinärmedicinska riktlinjer',checked:'2026-12-20'},
 body:{title:'Cats Protection: Cat body language',url:'https://www.cats.org.uk/help-and-advice/cat-behaviour/cat-body-language',type:'Kattskyddsorganisationens kunskapsmaterial',checked:'2026-12-06'},
 bellyTouch:{title:'Cats Protection: Understanding tummy tickling',url:'https://www.cats.org.uk/cats-blog/aint-misbehaving-tummy-tickling',type:'Kattskyddsorganisationens vägledning om beröring',checked:'2026-12-21'},
 pain:{title:'AniCura: Smärta hos katt',url:'https://www.anicura.se/for-djuragare/katt/fakta-och-rad/smarta-hos-katt/',type:'Veterinärmedicinsk information på svenska',checked:'2026-12-06'},
 changes:{title:'RSPCA: How can pain be recognised and monitored in cats?',url:'https://kb.rspca.org.au/categories/companion-animals/cats/caring-for-my-cat/how-can-pain-be-recognised-and-monitored-in-cats',type:'Djurskyddsorganisationens kunskapsmaterial',checked:'2026-12-06'},
 socialShy:{"title": "Cats Protection: Shy cats – how to help your cat relax", "url": "https://www.cats.org.uk/help-and-advice/cat-behaviour/shy-cats", "type": "Kattskyddsorganisationens vägledning", "checked": "2026-12-20"},
 socialSteps:{"title": "Cats Protection: Helping nervous cats overcome their fears", "url": "https://www.cats.org.uk/cats-blog/helping-nervous-cat-overcome-their-fears", "type": "Exempel från arbete med skygga katter på katthem", "checked": "2026-12-20"},
 socialKitten:{"title": "Cats Protection: The importance of kitten socialisation", "url": "https://www.cats.org.uk/cats-blog/socialising-your-kitten", "type": "Kattskyddsorganisationens material om kattungar", "checked": "2026-12-20"},
 socialEnrichment:{"title": "Best Friends Animal Society: Enrichment for shelter cats", "url": "https://bestfriends.org/network/resources-tools/enrichment-shelter-cats", "type": "Praktisk vägledning för katthem", "checked": "2026-12-20"},
 socialPlay:{"title": "Cats Protection: Cats and play", "url": "https://www.cats.org.uk/help-and-advice/cat-behaviour/cats-and-play", "type": "Kattskyddsorganisationens vägledning om lek", "checked": "2026-12-20"}
};
export const academyCourses=[{
 id:'body-language',version:1,title:'Kattens kroppsspråk',area:'Beteende och kommunikation',minutes:'10–15',status:'Pilot – källkontrollerad, lokal sakkunniggranskning återstår',reviewed_at:'2026-12-06',
 description:'Lär dig att uppmärksamma kattens signaler, respektera gränser och rapportera förändringar.',
 role:'Observera, dokumentera och rapportera enligt katthemmets kontaktvägar. Utbildningen ger inte behörighet att diagnostisera, ordinera behandling eller hantera katten utanför ditt uppdrag. Den ersätter inte praktisk introduktion eller lokala rutiner.',
 lessons:[
 {id:'introduction',title:'1. Börja med att observera',paragraphs:['Målet är att välja ett tryggt bemötande, inte att gissa exakt vad katten tänker. Se katten på avstånd innan du närmar dig. Låt den ha möjlighet att dra sig undan.','Fundera över en katt du känner: hur beter den sig vanligtvis när du kommer in? Skriv gärna en egen mental jämförelse inför nästa pass. Avvikelsen från individens vanliga beteende är viktig.'],takeaway:'Ge katten valmöjlighet och ta hjälp när du är osäker.',sources:['handling','changes']},
 {id:'communication',title:'2. Kattens kommunikation',paragraphs:['Katter kommunicerar med kroppen, läten och dofter. Spinnande är inte ett säkert kvitto på välmående; det kan även förekomma vid stress och smärta.','Observera först utan att röra katten. Vilka signaler ser och hör du? Förändras de när du ökar avståndet? En lugn stund är inte ett test som katten måste klara.'],takeaway:'Ett läte ger en ledtråd, inte hela svaret.',sources:['body','handling']},
 {id:'ears-eyes',image:{"src": "/api/academy/images/ears-eyes-v1.jpg", "alt": "Två illustrerade kattansikten: till vänster framåtriktade öron och mjukare uttryck, till höger öron åt sidan och större pupiller.", "caption": "Vänster: framåtriktade öron och mjukare uttryck. Höger: öron åt sidan och större pupiller. Signalerna måste tolkas tillsammans med ljus, kropp och situation.", "width": 1200, "height": 800, "ai_generated": true},title:'3. Öron och ögon',paragraphs:['Öron åt sidan eller bakåt kan signalera obehag. Stora pupiller måste tolkas tillsammans med ljus, kropp och situation; lek och rädsla kan båda påverka uttrycket.','Tänk dig två katter med stora pupiller: en jagar en leksak och en trycker bakom en bädd. Vilken ytterligare information behöver du innan du närmar dig?'],takeaway:'Sök flera signaler och undvik att stirra.',sources:['body','handling']},
 {id:'posture',image:{"src": "/api/academy/images/posture-v1.jpg", "alt": "Till vänster en stående katt med upprätt svans, till höger en katt som ligger på rygg med magen synlig.", "caption": "En upprätt svans kan följa vänlig kontakt. En synlig mage kan signalera trygghet. Låt magen vara och låt katten själv välja kontakt.", "width": 1200, "height": 800, "ai_generated": true},title:'4. Svans och kroppshållning',paragraphs:['En upprätt svans och mjuk kropp kan följa en vänlig kontakt. En spänd kropp och förändrade svansrörelser är skäl att vara uppmärksam.','När en katt rullar över på rygg och visar magen kan det vara ett tecken på tillit eller en avslappnad hälsning. Magen är en känslig och utsatt del av kroppen. Många katter upplever beröring där som obehaglig eller hotfull och kan snabbt försvara sig genom att gripa tag i handen, bitas, rivas eller sparka med bakbenen. Även en katt som nyss verkade lugn kan reagera så.','På katthemmet är en trygg grundregel att låta magen vara, särskilt när du ännu inte känner katten. Hälsa lugnt och låt katten välja om den vill närma sig. Om katten söker beröring kan du prova en kort, försiktig klapp på huvudet eller kinden. Pausa och låt katten välja om kontakten ska fortsätta.','Avsluta kontakten lugnt om katten spänner kroppen, rycker med svansen, vrider öronen åt sidan eller bakåt, griper efter handen eller försöker gå undan. Ge katten utrymme. Straffa aldrig en katt som försvarar sig. Rapportera ett bett eller en rivskada enligt katthemmets rutiner.'],takeaway:'När en katt visar magen, respektera tilliten genom att låta magen vara. Det minskar risken för bett, rivskador och stress.',sources:['body','handling','bellyTouch']},
 {id:'whole',title:'5. Tolka helheten',paragraphs:['Förändrat gömmande, aptit eller rörelsemönster kan förekomma vid ohälsa. En stilla eller tyst katt är inte säkert en smärtfri katt. Jämför med vad som är normalt för just den individen.','Det går inte att avgöra en diagnos från enstaka signaler. Beskriv vad du faktiskt ser och rapportera till ansvarig; låt veterinär bedöma orsaken.'],takeaway:'Avvikande beteende behöver uppmärksammas även om katten inte låter.',sources:['pain','changes']},
 {id:'practice',image:{"src": "/api/academy/images/give-space-v1.jpg", "alt": "En volontär sitter på avstånd med händerna i knät. Katten sitter i ett öppet gömställe med fri väg ut.", "caption": "Låt katten behålla sitt gömställe och möjlighet att gå undan. Volontären väntar utan att sträcka fram händerna eller blockera öppningen.", "width": 1200, "height": 800, "ai_generated": true},title:'6. Praktiska situationer',paragraphs:['Maja spänner kroppen och vrider öronen bakåt under klappning. Avsluta kontakten lugnt och ge utrymme. Försök inte lyfta henne för att fortsätta.','Leo brukar komma fram, men ligger nu gömd och har lämnat maten. Notera tid, matintag och beteende och kontakta ansvarig skyndsamt enligt lokal rutin. Vänta inte på att kunna namnge en sjukdom.','Öva på en saklig rapport: ”Klockan 09 låg Leo kvar i bädden. Maten från morgonen stod kvar. Han kom inte fram som han brukar.” Skilj observationen från din tolkning.'],takeaway:'Dokumentera konkret och ta hjälp. Akuta tecken ska aldrig vänta på en utbildning.',sources:['handling','pain','changes']}
 ],
 questions:[
 {id:'contact',text:'En katt vänder öronen bakåt och spänner kroppen när du klappar den. Vad gör du?',options:['Fortsätter klappa katten','Avslutar kontakten och ger katten utrymme','Lyfter upp katten'],correct:1,explanation:'Avsluta kontakten lugnt när katten visar obehag. Ge utrymme och möjlighet att dra sig undan.',sources:['handling','body']},
 {id:'purring',text:'Betyder spinnande alltid att katten mår bra?',options:['Ja','Nej'],correct:1,explanation:'Spinnande kan också förekomma vid stress eller smärta. Se till hela beteendet och situationen.',sources:['body']},
 {id:'pupils',text:'En katt har stora pupiller. Vad kan du dra för slutsats?',options:['Katten är alltid rädd','Katten är alltid lekfull','Jag behöver observera helheten och omgivningen'],correct:2,explanation:'Pupiller räcker inte för en säker slutsats. Väg in ljus, övriga signaler och vad som händer omkring katten.',sources:['handling','body']},
 {id:'change',text:'En normalt social katt gömmer sig plötsligt och vill inte äta. Vad gör du?',options:['Dokumenterar och kontaktar ansvarig skyndsamt','Utgår från att katten vill sova','Försöker själv diagnostisera katten'],correct:0,explanation:'Förändrat beteende tillsammans med minskad aptit behöver rapporteras. Beskriv observationerna; ansvarig ordnar fortsatt bedömning.',sources:['pain','changes']},
 {id:'belly',text:'En katt ligger på rygg och visar magen. Hur bör du bemöta katten?',options:['Den vill alltid bli klappad på magen','Låt magen vara och låt katten själv välja kontakt','Den är alltid rädd'],correct:1,explanation:'En synlig mage kan vara ett tecken på trygghet. Beröring på magen kan ändå utlösa ett snabbt försvar med tänder och klor. Hälsa lugnt, låt magen vara och erbjud bara kort beröring på huvud eller kind om katten själv söker kontakt.',sources:['body','handling','bellyTouch']},
 {id:'responsibility',text:'Vad är din viktigaste uppgift som volontär i de här situationerna?',options:['Att ställa diagnoser','Att själv ordinera behandling','Att observera, dokumentera och rapportera'],correct:2,explanation:'Din uppgift här är att upptäcka och förmedla förändringar enligt katthemmets rutin. Medicinsk bedömning och ordination hör till veterinären.',sources:['changes','handling']}
 ]
},{
 "id": "socialisation",
 "version": 1,
 "title": "Socialisering – trygg kontakt på kattens villkor",
 "area": "Trygghet och socialisering",
 "minutes": "15–20",
 "status": "Pilot – källkontrollerad, lokal sakkunniggranskning återstår",
 "reviewed_at": "2026-12-20",
 "description": "Bygg förtroende med skygga katter genom lugn närvaro, frivillig kontakt och små steg. Kattens kroppsspråk rekommenderas som förkunskap.",
 "role": "Följ katthemmets individuella plan, hygienrutiner och ansvarsfördelning. Utbildningen ersätter inte praktisk handledning och ger ingen ny hanteringsbehörighet, grönmarkering eller rätt att diagnostisera eller behandla.",
 "lessons": [
  {
   "id": "goal",
   "title": "1. Trygghet är målet",
   "paragraphs": [
    "Här betyder socialiseringsarbete att stödja kattens trygghet med människor. Läs gärna Kattens kroppsspråk först. Följ den individuella plan som ansvarig har bestämt.",
    "Framsteg kan vara att katten kan vara kvar lugnt när du kommer in. Att den blir en knäkatt är inget krav. En vuxen, mycket skygg katt behöver individuell bedömning; vi lovar ingen viss utveckling eller tidsgräns."
   ],
   "takeaway": "Bedöm framsteg utifrån individens trygghet.",
   "sources": [
    "socialShy",
    "socialSteps"
   ]
  },
  {
   "id": "prepare",
   "title": "2. Förbered en lugn situation",
   "paragraphs": [
    "Läs överlämningen: vad är tillåtet för just katten idag? Kontrollera hygienrutiner, godkända leksaker och eventuell specialkost. Ordna kontakt med ansvarig om planen är oklar.",
    "Bevara gömställen och fri väg undan. Dämpa störningar och rör dig lugnt. I övningsexemplet väljer du en plats vid sidan av bädden så att du inte blockerar öppningen."
   ],
   "takeaway": "Skapa förutsägbarhet innan du ber katten om något.",
   "sources": [
    "socialEnrichment",
    "socialShy"
   ],
   "image": {
    "src": "/api/academy/images/give-space-v1.jpg",
    "alt": "En volontär sitter lugnt på avstånd från en katt i ett gömställe med fri väg ut.",
    "caption": "Katten får själv välja avstånd och om den vill närma sig. Ett gömställe ska vara en trygg plats. Illustrationen är ett exempel, ingen bedömning av en verklig katt.",
    "width": 1200,
    "height": 800,
    "ai_generated": true
   }
  },
  {
   "id": "signals",
   "title": "3. Läs signalerna och ge utrymme",
   "paragraphs": [
    "En katt som trycker sig undan, blir stel, fräser eller vrider öronen bakåt behöver mer utrymme. Avbryt närmandet lugnt och öka avståndet. En orörlig katt är inte automatiskt avslappnad.",
    "I övningsexemplet ligger Siri helt stilla när handen närmar sig, men kroppen är spänd. Du drar tillbaka handen och väntar. Frånvaro av protest är inte samma sak som att katten vill bli rörd."
   ],
   "takeaway": "Backa redan vid tidiga tecken på obehag.",
   "sources": [
    "body",
    "socialShy"
   ],
   "image": {
    "src": "/api/academy/images/ears-eyes-v1.jpg",
    "alt": "Två illustrerade kattansikten med olika öronställning och pupillstorlek.",
    "caption": "Spända ansiktsuttryck och öron åt sidan kan vara skäl att öka avståndet. Tolka flera signaler tillsammans; ljuset påverkar också pupillerna.",
    "width": 1200,
    "height": 800,
    "ai_generated": true
   }
  },
  {
   "id": "small-steps",
   "title": "4. Bygg förtroende i små steg",
   "paragraphs": [
    "Börja på ett avstånd där katten kan vara lugn. Sitt stilla och låt den vänja sig vid din närvaro. Gå vidare först när kattens beteende och den individuella planen stödjer det.",
    "Exempel på nästa steg är att tala mjukt eller låta katten själv komma närmare. Öka inte avståndskrav, rörelse och beröring samtidigt. Om katten blir orolig återgår du till ett lättare steg eller avslutar."
   ],
   "takeaway": "Katten styr takten. Nästa volontär fortsätter från samma plan.",
   "sources": [
    "socialSteps"
   ]
  },
  {
   "id": "reward",
   "title": "5. Lek och belöningar",
   "paragraphs": [
    "Använd godkända belöningar enligt kattens kostplan. Lägg en liten belöning på en trygg plats i stället för att kräva att en rädd katt tar den från handen. Locka inte fram katten för att sedan gripa tag i den.",
    "Om katten uppskattar lek kan en lämplig leksak ge positiv samvaro. Lek med föremål, inte händer eller fötter, och undvik att hetsa upp katten. Ordinarie mat och vatten ska ges enligt rutinen oavsett om katten vill delta."
   ],
   "takeaway": "Belöningar ska ge en positiv erfarenhet, inte press.",
   "sources": [
    "handling",
    "socialEnrichment",
    "socialPlay"
   ]
  },
  {
   "id": "touch",
   "title": "6. När katten söker kontakt",
   "paragraphs": [
    "Låt katten ta initiativ. Följ planen och erbjud bara kort, försiktig beröring om den verkar bekväm med det. Pausa och se om katten själv söker fortsatt kontakt.",
    "I övningsexemplet stryker sig Bosse mot benet men går sedan undan. Du låter honom gå. Du följer inte efter för att lyfta honom. Att vilja vara nära betyder inte att vilja bli buren."
   ],
   "takeaway": "Ge katten möjlighet att både börja och avsluta kontakten.",
   "sources": [
    "socialSteps",
    "handling"
   ]
  },
  {
   "id": "kittens",
   "title": "7. Kattungar och vuxna har olika förutsättningar",
   "paragraphs": [
    "Kattungars tidiga erfarenheter av människor har stor betydelse. Cats Protection beskriver ungefär två till sju veckor som en viktig socialiseringsperiod. Det betyder inte att lärande upphör efter den åldern.",
    "Arbeta med kattungar enligt en åldersanpassad plan och ta hänsyn till mamman, hälsa och smittskydd. En vuxen katts rädsla ska inte bemötas genom att påtvinga den samma hantering. Ta hjälp av ansvarig när bakgrund eller behov är okända."
   ],
   "takeaway": "Tidiga erfarenheter är viktiga; varje katt behöver en egen plan.",
   "sources": [
    "socialKitten",
    "handling"
   ]
  },
  {
   "id": "handover",
   "title": "8. Dokumentera och ta hjälp",
   "paragraphs": [
    "Beskriv situation, avstånd, kattens reaktion och vad du gjorde. Ett eget övningsexempel: ”Satt vid dörren. Siri kom fram till bäddkanten. När jag reste mig gick hon in igen; jag ökade avståndet.” Skriv inte enbart att hon var snäll eller besvärlig.",
    "En plötslig förändring, minskad aptit eller misstänkt smärta behöver rapporteras skyndsamt enligt lokal rutin. Fortsätt inte träningen för att testa om det går över. Ansvarig ordnar bedömning och justerar planen vid behov."
   ],
   "takeaway": "Saklig överlämning hjälper nästa person att välja rätt steg.",
   "sources": [
    "socialEnrichment",
    "pain"
   ]
  }
 ],
 "questions": [
  {
   "id": "goal",
   "text": "Vad är ett rimligt mål för arbetet med en skygg katt?",
   "options": [
    "Att katten ska låta alla bära den",
    "Att katten blir tryggare utifrån sina förutsättningar",
    "Att den aldrig använder ett gömställe"
   ],
   "correct": 1,
   "explanation": "Trygghet och valmöjlighet är viktigare än ett bestämt krav på kontakt.",
   "sources": [
    "socialShy"
   ]
  },
  {
   "id": "hide",
   "text": "Katten ligger i sitt gömställe. Hur börjar du?",
   "options": [
    "Tar bort bädden",
    "Sträcker in handen tills den kommer fram",
    "Behåller gömstället och börjar lugnt på avstånd"
   ],
   "correct": 2,
   "explanation": "Gömstället ger trygghet. Katten ska kunna välja om den vill närma sig.",
   "sources": [
    "socialShy"
   ]
  },
  {
   "id": "freeze",
   "text": "Katten är stilla men spänd när du närmar dig. Vad gör du?",
   "options": [
    "Stannar upp och ökar avståndet",
    "Tolkar stillheten som att beröring är okej",
    "Lyfter den innan den hinner springa"
   ],
   "correct": 0,
   "explanation": "Stelhet kan vara tecken på obehag. Ge utrymme i stället för att öka kravet.",
   "sources": [
    "body",
    "socialShy"
   ]
  },
  {
   "id": "steps",
   "text": "När är det lämpligt att gå vidare i den individuella planen?",
   "options": [
    "När en viss tid har gått",
    "När katten är bekväm med det nuvarande steget och planen stödjer det",
    "Varje gång en ny volontär kommer"
   ],
   "correct": 1,
   "explanation": "Gå fram stegvis efter kattens reaktioner. Backa eller avsluta vid oro.",
   "sources": [
    "socialSteps"
   ]
  },
  {
   "id": "food",
   "text": "En rädd katt tar inte godis ur handen. Vad är ett bättre alternativ?",
   "options": [
    "Hålla inne nästa måltid",
    "Föra handen närmare ansiktet",
    "Lägga en godkänd belöning på tryggt avstånd och låta katten välja"
   ],
   "correct": 2,
   "explanation": "Belöningen ska inte tvinga katten närmare än den klarar. Ordinarie utfodring följer rutinen.",
   "sources": [
    "handling"
   ]
  },
  {
   "id": "play",
   "text": "Hur använder du lek i kontakten?",
   "options": [
    "Med lämplig leksak och hänsyn till kattens reaktion",
    "Med händerna så katten vänjer sig vid dem",
    "Genom att fortsätta även när katten blir tydligt stressad"
   ],
   "correct": 0,
   "explanation": "Använd föremål i leken och undvik för hög uppvarvning. Anpassa aktiviteten till individen.",
   "sources": [
    "socialPlay",
    "socialEnrichment"
   ]
  },
  {
   "id": "pause",
   "text": "Katten går undan efter en kort klapp. Vad gör du?",
   "options": [
    "Följer efter för att träna uthållighet",
    "Låter katten avsluta kontakten",
    "Håller kvar den tills den slappnar av"
   ],
   "correct": 1,
   "explanation": "Frivillig kontakt omfattar möjligheten att gå undan.",
   "sources": [
    "socialSteps",
    "handling"
   ]
  },
  {
   "id": "kitten",
   "text": "Vad innebär kattungens tidiga socialiseringsperiod?",
   "options": [
    "Att vuxna katter inte kan lära sig något",
    "Att alla kattungar ska hanteras likadant",
    "Att tidiga positiva erfarenheter är viktiga, med hänsyn till individ och plan"
   ],
   "correct": 2,
   "explanation": "Tidiga erfarenheter spelar stor roll. Fortsatt lärande och individanpassning behövs också senare.",
   "sources": [
    "socialKitten",
    "handling"
   ]
  },
  {
   "id": "change",
   "text": "En katt som brukat söka kontakt gömmer sig plötsligt och äter sämre. Vad gör du?",
   "options": [
    "Avbryter och kontaktar ansvarig skyndsamt",
    "Tränar extra länge",
    "Utgår från att katten bara är ovan vid mig"
   ],
   "correct": 0,
   "explanation": "Förändrat beteende och aptit kan behöva medicinsk bedömning. Rapportera i stället för att pressa fram kontakt.",
   "sources": [
    "pain"
   ]
  },
  {
   "id": "report",
   "text": "Vilken överlämning hjälper nästa volontär mest?",
   "options": [
    "Katten var dum idag",
    "Katten blev nog glad",
    "Vad du gjorde, kattens synliga reaktion och när du backade"
   ],
   "correct": 2,
   "explanation": "Konkreta observationer hjälper ansvarig att följa och anpassa den individuella planen.",
   "sources": [
    "socialEnrichment"
   ]
  }
 ]
}];
