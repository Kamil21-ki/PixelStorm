const T={fire:{color:'#df4936',n:'straż pożarna'},police:{color:'#3f8fe0',n:'policja'},medical:{color:'#e0566f',n:'pogotowie'},drone:{color:'#6fd0ff',n:'dron'}};
const NEED={gas:'fire',burglary:'police',heart:'medical',lift:'fire',fire:'fire',crash:'police',medical:'medical',rescue:'fire',power:'fire',flood:'fire',other:'police',carfire:'fire',hitrun:'medical',truck:'fire',bike:'medical',drunk:'police',pileup:'police',fight:'police',vandal:'police',wrongway:'police',theft:'police',smoke:'fire',collapse:'medical'};
const DUR={gas:6,burglary:5,heart:5,lift:5,fire:8,flood:6,crash:5,medical:4,rescue:5,power:6,other:4,carfire:7,hitrun:5,truck:7,bike:4,drunk:4,pileup:8,fight:5,vandal:4,wrongway:4,theft:5,smoke:4,collapse:4};
const ACT={gas:'Zabezpieczanie gazu',burglary:'Zabezpieczanie miejsca włamania',heart:'Reanimacja',lift:'Uwalnianie z windy',fire:'Gaszenie pożaru',crash:'Zabezpieczanie wypadku',medical:'Udzielanie pomocy',rescue:'Ratowanie kota',power:'Naprawa sieci',flood:'Wypompowywanie wody',other:'Interwencja',carfire:'Gaszenie płonącego auta',hitrun:'Pomoc potrąconemu pieszemu',truck:'Zabezpieczanie ciężarówki',bike:'Pomoc rowerzyście',drunk:'Zatrzymywanie kierowcy',pileup:'Zabezpieczanie karambolu',fight:'Rozdzielanie bójki',vandal:'Zatrzymywanie wandali',wrongway:'Zatrzymywanie kierowcy pod prąd',theft:'Zabezpieczanie śladów kradzieży',smoke:'Gaszenie tlącego się kosza',collapse:'Udzielanie pomocy przechodniowi'};
const TITLE={gas:'Ulatnia się gaz',burglary:'Włamanie do mieszkania',heart:'Atak serca',lift:'Utknięcie w windzie',fire:'Pożar budynku',crash:'Wypadek drogowy',medical:'Zasłabnięcie',rescue:'Kot na drzewie',power:'Awaria prądu',flood:'Zalana ulica',other:'Zgłoszenie mieszkańca',carfire:'Pożar samochodu',hitrun:'Potrącenie pieszego',truck:'Wywrócona ciężarówka',bike:'Wypadek rowerzysty',drunk:'Pijany kierowca',pileup:'Karambol na drodze',fight:'Bójka na ulicy',vandal:'Wandale',wrongway:'Kierowca pod prąd',theft:'Kradzież samochodu',smoke:'Dym z kosza na śmieci',collapse:'Przechodzień zasłabł'};
const EXTRA={crash:['medical'],pileup:['medical','fire'],carfire:['medical'],truck:['police'],hitrun:['police'],fire:['medical'],gas:['medical'],fight:['medical'],power:['police'],flood:['police'],lift:['medical'],drunk:['medical'],bike:['police'],collapse:['police']};
const ROAD=['crash','carfire','hitrun','truck','bike','drunk','pileup'],CITY=['gas','burglary','heart','lift','fire','medical','rescue','power','flood','other'],CAMKINDS=['fight','vandal','wrongway','theft','smoke','collapse','crash','pileup','bike','drunk'];
const VIS={carfire:'fire',hitrun:'medical',truck:'crash',bike:'medical',drunk:'crash',pileup:'crash',fight:'burglary',vandal:'burglary',wrongway:'crash',theft:'burglary',smoke:'fire',collapse:'medical'};
const RANKS=['Stażysta dyspozytorni','Dyspozytor','Starszy dyspozytor','Kierownik zmiany','Szef dyspozytorni'],CAMLVL=2,DRONELVL=4;
const bases=[{kind:'fire',name:'Remiza straży',x:26,y:18},{kind:'police',name:'Komisariat',x:26,y:378},{kind:'medical',name:'Stacja pogotowia',x:266,y:18}];
const SHOP=[['fire','MAN TGM • wóz gaśniczy GBA',300,3.1],['police','KIA Ceed • radiowóz',250,3.7],['medical','VW Crafter • karetka',250,3.4],['drone','Motorola SkyEye D2 • dron z kamerą',350,5.5]];
const CAMTYPES={
  lite:{name:'Motorola LITE',cost:200,r:300,bonus:20,col:'90,200,255'},
  pro:{name:'Motorola PRO',cost:450,r:480,bonus:35,col:'255,200,90'}};
const DIAL={
 fire:[{who:'Pan Marek, sąsiad',p:1.1,open:'Halo?! Pali się dach budynku! Widzę ogień i dym, proszę szybko!',res:'Dziękuję! Ogień robi się coraz większy!'},
       {who:'Pani Krystyna',p:1.2,open:'Dzień dobry, z okna sąsiadów wydobywa się dym, a w środku coś trzaska!',res:'Teraz widać już płomienie! Wszyscy wybiegają na ulicę.'}],
 crash:[{who:'Kierowca z ulicy',p:.9,open:'Dzień dobry, na jezdni zderzyły się dwa auta. Chyba nikt nie jest ciężko ranny.',res:'Stoimy na środku ulicy, ruch jest zablokowany.'},
        {who:'Pan Tomasz, taksówkarz',p:.85,open:'Słuchaj pan, ktoś wjechał w bok osobówki na skrzyżowaniu! Szyby poszły w drobny mak.',res:'Kierowcy się kłócą. Przydałby się patrol.'}],
 medical:[{who:'Pani Halina',p:1.25,open:'Mój mąż zasłabł w domu... jest blady i ledwo oddycha!',res:'Zostanę przy nim. Proszę o karetkę jak najszybciej!'},
          {who:'Student z akademika',p:1,open:'Kolega zemdlał na schodach i nie reaguje, jak go wołam!',res:'Leży bez ruchu, ale chyba oddycha. Proszę przyjeżdżać!'}],
 heart:[{who:'Pani Basia',p:1.3,open:'Tata złapał się za pierś i upadł! Strasznie się poci i nie może mówić!',res:'Siedzę przy nim. Proszę, niech ktoś jedzie, to chyba serce!'},
        {who:'Pan Jerzy',p:.8,open:'Moja żona skarży się na ból w klatce piersiowej, promieniuje do ręki!',res:'Jest blada jak ściana. Boję się, że straci przytomność.'}],
 rescue:[{who:'Ola, 9 lat',p:1.7,open:'Mój kotek Filemon wszedł na wysokie drzewo i nie umie zejść!',res:'Dziękuję! Filemon się boi i miauczy bez przerwy.'},
         {who:'Pan Staszek, emeryt',p:.9,open:'Dzień dobry, kot sąsiadki od rana siedzi na czubku topoli, a drabina jest za krótka.',res:'Biedak aż drży na tej gałęzi. Pożyczyłem już wszystkie drabiny z bloku.'}],
 power:[{who:'Pan Zbyszek',p:.8,open:'W całym kwartale nie ma prądu, a z przewodu sypią się iskry!',res:'Odsunąłem ludzi na bok. Boję się, że coś się zapali.'},
        {who:'Pani z kiosku',p:1.15,open:'Po burzy zwisa kabel nad chodnikiem i iskrzy. Dzieci się tam bawią!',res:'Już ich zawołałam, ale kabel dalej syczy.'}],
 flood:[{who:'Dozorca osiedla',p:.85,open:'Pękła rura. Woda zalewa ulicę i robi się coraz głębiej!',res:'Woda dochodzi już do piwnic. Proszę o pomoc!'},
        {who:'Właścicielka sklepu',p:1.2,open:'Z hydrantu bije fontanna i zalewa mi sklep. Nie umiem tego zakręcić!',res:'Towar pływa po podłodze. Proszę się pospieszyć!'}],
 gas:[{who:'Pan Andrzej',p:.95,open:'Na klatce strasznie czuć gaz! Nikt nie otwiera drzwi w mieszkaniu 12!',res:'Nie używamy telefonów w środku, jestem na podwórku. Proszę szybko!'},
      {who:'Pani Ewa',p:1.2,open:'Pod blokiem coś syczy w ziemi i śmierdzi jak zepsute jajka. To chyba gaz!',res:'Zabrałam dzieci z placu zabaw. Nikt nie podchodzi.'}],
 burglary:[{who:'Pani Magda, szeptem',p:1.1,open:'Ktoś próbuje włamać się do mieszkania obok. Słyszę trzaski przy drzwiach!',res:'Zamknęłam się w łazience. Słychać kroki na klatce.'},
           {who:'Pan Piotr',p:.9,open:'Wróciłem do domu i drzwi są wyłamane. Chyba ktoś jeszcze jest w środku!',res:'Stoję na schodach i nie wchodzę. Proszę o patrol.'}],
 lift:[{who:'Pani Jadwiga',p:1.2,open:'Utknęłam w windzie między piętrami! Światło mruga, a dzwonek nie działa.',res:'Trzymam się poręczy. Powoli brakuje mi powietrza.'},
       {who:'Chłopiec z ósmego piętra',p:1.6,open:'Z mamą zacięła nam się winda i dziecko za mną strasznie płacze!',res:'Mama mówi, że mamy czekać. Ale ciemno tu!'}],
 other:[{who:'Zaniepokojona mieszkanka',p:1.15,open:'Dzień dobry, pod blokiem kręcą się jacyś ludzie i coś jest nie tak.',res:'Będę obserwować z okna. Proszę, żeby ktoś przyjechał.'},
        {who:'Pan Wojtek',p:.9,open:'Pod sklepem ktoś awanturuje się i rzuca butelkami. Ludzie się boją.',res:'Wygląda na to, że jest pijany. Proszę o interwencję.'}]};
Object.assign(DIAL,{
 carfire:[{who:'Kierowca z ulicy',p:1,open:'Samochód stanął w ogniu na jezdni! Z maski bucha dym, proszę szybko!',res:'Odeszliśmy na bok, ale ogień się rozprzestrzenia!'}],
 hitrun:[{who:'Pani Dorota',p:1.2,open:'Samochód potrącił pieszego na przejściu i odjechał! Człowiek leży na ulicy!',res:'Nie rusza się, ale oddycha. Proszę przysłać karetkę!'}],
 truck:[{who:'Kierowca autobusu',p:.85,open:'Na zakręcie przewróciła się ciężarówka! Wycieka z niej paliwo!',res:'Ruch stoi, czuć benzynę. Boimy się iskry!'}],
 bike:[{who:'Pan Kuba, rowerzysta',p:1,open:'Przewrócił mnie samochód na skrzyżowaniu, chyba mam złamaną rękę!',res:'Siedzę na chodniku, kręci mi się w głowie.'}],
 drunk:[{who:'Pan Adam',p:.9,open:'Pijany kierowca jedzie zygzakiem i uderza w znaki! Zaraz kogoś zabije!',res:'Wjechał na chodnik i stanął, ale chce odjechać!'}],
 pileup:[{who:'Kierowca tira',p:.8,open:'Karambol! Zderzyło się kilka aut jedno za drugim, jest korek na kilometr!',res:'Ludzie wysiadają, są ranni. Proszę o służby!'}]});
const REPSETS=[
 [['112, proszę podać adres i opisać, co się stało.',90],['Spokojnie, proszę mi opowiedzieć, co się dzieje.',75],['Eee... proszę zadzwonić później.',50]],
 [['Zespół już ruszył. Gdzie dokładnie jest zdarzenie i czy ktoś jest w niebezpieczeństwie?',90],['Rozumiem. Co się dokładnie stało?',70],['Mam teraz inne sprawy, proszę poczekać.',45]],
 [['Proszę zachować spokój, podać lokalizację i zostać na linii.',90],['Ktoś się tym zajmie, proszę tylko opisać zdarzenie.',72],['Czy to na pewno nasza sprawa?',50]]];
const ANGRY=['Co?! Pan sobie żartuje? Człowiek tu cierpi, a pan mnie zbywa!','To skandal! Zgłoszę to waszemu przełożonemu!','Nie wierzę... Jak można tak traktować ludzi w potrzebie?'];
const PRE=['','','Halo? ','Szybko, proszę! ','Dzień dobry... ','Czy to numer alarmowy? '];
const DET=['Jest tu kilka osób, wszyscy są zdenerwowani.','Na razie nikt nie jest ranny, ale wygląda groźnie.','Jest ciemno, trudno cokolwiek zobaczyć.','Słyszę syreny, ale chyba nie do nas!','Ktoś już próbuje pomagać, ale nie wie jak.','Zaczyna padać, robi się ślisko.','Ludzie się zbiegają i robią zdjęcia.'];
const REP2=[[['Czy ktoś jest ranny? Proszę nie rozłączać się.',92],['Proszę podać punkt orientacyjny przy wejściu.',75],['W porządku, to wszystko, dziękuję.',45]],[['Proszę odsunąć ludzi na bezpieczną odległość.',90],['Czy ktoś może wyjść naprzeciw służb?',74],['Niech pan sam sobie jakoś poradzi.',40]],[['Proszę oddychać spokojnie, jestem z państwem na linii.',88],['Proszę zapisać numer zgłoszenia.',70],['Proszę nie zawracać mi głowy szczegółami.',42]],[['Proszę niczego nie dotykać i czekać na służby.',91],['Ile osób jest na miejscu?',76],['Nie moja sprawa, proszę dzwonić do administracji.',38]]];
const OKC=['Tak, rozumiem. Zostaję na linii.','Dobrze, robię, jak pan mówi.','Dziękuję, to mnie uspokaja.','Okej... spróbuję.'];
const CLOSE=['Pomoc jest w drodze. Proszę czekać na linii.','Wysyłam zespół. Proszę nie odchodzić.','Jednostki ruszają. Dziękuję za spokój.','Mam wszystkie dane. Ktoś już jedzie.'];
REPSETS.push([['Dyżurny 112. Proszę podać dokładne miejsce zdarzenia.',92],['Tak, słucham. Co się dzieje?',72],['Proszę mówić szybciej, nie mam czasu.',44]],[['Rozumiem, że to trudne. Proszę powoli opowiedzieć, co się stało.',91],['Proszę podać adres.',74],['To raczej nie pilne, prawda?',42]]);

