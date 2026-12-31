package at.railposition.companion;

import android.Manifest;
import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    final int ink=Color.rgb(20,53,48),muted=Color.rgb(107,126,120),green=Color.rgb(19,121,98);
    Button journeyButton,journeyPause;TextView journeyTitle,journeyDetail,journeyDuration,journeyStart;boolean readyLocationAttempted=false;
    Button alarmButton,silenceButton,disconnectButton,markButton;SeekBar volumeSlider;TextView volumeLabel;boolean volumeDragging=false;Switch signalToggle,searchToggle;LinearLayout searchPanel;SignalView signalView;
    Button provider;TextView providerStatus,searchComparison;LinearLayout signalControls;long providerCheckedAt=0;
    TextView guardNotice,guardStatus,guardSignal,guardFeedback,guardMarks;Button guardArm,connectGuard;Switch autoBluetooth;boolean autoAttempted=false;TextView status,detail,destination;AlertDialog devicesDialog;Devices devices;Button start;Handler handler=new Handler();
    final Runnable refresh=new Runnable(){public void run(){render();handler.postDelayed(this,1000);}};
    int dp(int v){return Math.round(v*getResources().getDisplayMetrics().density);}
    TextView text(String s,int size,int color){TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);t.setPadding(0,dp(5),0,dp(5));return t;}
    GradientDrawable bg(int color,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;}
    Button button(String label,boolean solid){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setTextColor(solid?Color.WHITE:ink);b.setTextSize(15);b.setBackground(bg(solid?ink:Color.rgb(230,237,231),12));LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(53));lp.topMargin=dp(10);b.setLayoutParams(lp);return b;}
    @Override public void onCreate(Bundle b){super.onCreate(b);devices=new Devices(this);devices.all();
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(Color.rgb(248,250,247));
        LinearLayout root=new LinearLayout(this);root.setOrientation(1);root.setPadding(dp(28),dp(48),dp(28),dp(30));scroll.addView(root);
        LinearLayout brand=new LinearLayout(this);brand.setGravity(Gravity.CENTER_VERTICAL);ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.railnet_logo);brand.addView(logo,new LinearLayout.LayoutParams(dp(40),dp(40)));TextView wordmark=text("  RailNet",23,ink);wordmark.setTypeface(null,Typeface.BOLD);brand.addView(wordmark);root.addView(brand);root.addView(text("DEINE ZUGFAHRT. GEMEINSAM VERBUNDEN.",10,muted));
        TextView title=text("Deine Zugfahrt",26,ink);title.setTypeface(null,Typeface.BOLD);title.setPadding(0,dp(30),0,dp(16));root.addView(title);
        root.addView(text("Eine Fahrt. Auf Handy und Notebook synchron.",14,muted));
        LinearLayout trip=new LinearLayout(this);trip.setOrientation(1);trip.setGravity(Gravity.CENTER);trip.setPadding(dp(20),dp(20),dp(20),dp(20));trip.setBackground(bg(Color.rgb(235,243,236),20));root.addView(trip,new LinearLayout.LayoutParams(-1,-2));
        journeyTitle=text("Notebook verbinden",20,ink);journeyTitle.setTypeface(null,Typeface.BOLD);trip.addView(journeyTitle);
        journeyDuration=text("",28,green);journeyDuration.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);journeyDuration.setGravity(Gravity.CENTER);journeyDuration.setPadding(0,dp(10),0,0);journeyDuration.setTooltipText("Zeit seit dem Start der Zugfahrt, inklusive Pausen. Aufnahme und Netztests pausieren unabhängig davon.");journeyDuration.setVisibility(View.GONE);trip.addView(journeyDuration);
        journeyStart=text("",12,muted);journeyStart.setGravity(Gravity.CENTER);journeyStart.setVisibility(View.GONE);trip.addView(journeyStart);
        journeyButton=button("▶\nZugfahrt starten",true);journeyButton.setTextSize(18);journeyButton.setGravity(Gravity.CENTER);journeyButton.setBackground(bg(ink,90));LinearLayout.LayoutParams round=new LinearLayout.LayoutParams(dp(170),dp(170));round.topMargin=dp(16);round.bottomMargin=dp(12);trip.addView(journeyButton,round);
        journeyButton.setOnClickListener(v->{String phase=GuardService.journeyPhase;if(phase.equals("idle")){begin();journeyAction("start");}else new AlertDialog.Builder(this).setTitle("Zugfahrt beenden?").setMessage("Die Aufzeichnung wird abgeschlossen und der Diebstahlschutz am Notebook disarmed.").setPositiveButton("Beenden",(d,w)->journeyAction("end")).setNegativeButton("Weiterfahren",null).show();});
        journeyPause=button("Pause",false);trip.addView(journeyPause);journeyPause.setOnClickListener(v->journeyAction(GuardService.journeyPhase.equals("paused")?"resume":"pause"));
        journeyDetail=text("Warte auf bestätigten Status vom Notebook.",13,muted);journeyDetail.setGravity(Gravity.CENTER);trip.addView(journeyDetail);

        LinearLayout card=new LinearLayout(this);card.setOrientation(1);card.setPadding(dp(20),dp(18),dp(20),dp(18));card.setBackground(bg(Color.rgb(235,243,236),16));LinearLayout.LayoutParams clp=new LinearLayout.LayoutParams(-1,-2);clp.topMargin=dp(24);card.setLayoutParams(clp);
        status=text("Bereit zum Koppeln",19,ink);status.setTypeface(null,Typeface.BOLD);detail=text("Standortfreigabe ist ausgeschaltet.",13,muted);card.addView(status);card.addView(detail);root.addView(card);
        destination=text("Noch kein Mac gekoppelt",12,muted);destination.setPadding(0,dp(20),0,dp(6));root.addView(destination);
        start=button("Standortdienst aktivieren",true);root.addView(start);start.setOnClickListener(v->{if(LocationService.running){stopService(new Intent(this,LocationService.class));render();}else begin();});
        LinearLayout pairingBox=new LinearLayout(this);pairingBox.setOrientation(1);pairingBox.setVisibility(View.GONE);Button newDevice=button("Weiteres Notebook koppeln …",false);root.addView(newDevice);root.addView(pairingBox);newDevice.setTooltipText("Ein bereits gespeichertes Notebook muss nicht erneut gekoppelt werden.");newDevice.setOnClickListener(v->pairingBox.setVisibility(pairingBox.getVisibility()==View.VISIBLE?View.GONE:View.VISIBLE));Button scan=button("QR-Code am Mac scannen",false);pairingBox.addView(scan);scan.setOnClickListener(v->GmsBarcodeScanning.getClient(this).startScan().addOnSuccessListener(code->{if(code.getRawValue()!=null)confirmPair(code.getRawValue());}).addOnFailureListener(e->message("Scanner nicht verfügbar", "Du kannst den Kopplungstext stattdessen einfügen. "+e.getMessage())));
        Button paste=button("Kopplungstext einfügen",false);pairingBox.addView(paste);paste.setOnClickListener(v->{EditText input=new EditText(this);input.setMinLines(3);input.setHint("Kopplungstext von der Mac-App");new AlertDialog.Builder(this).setTitle("Mac koppeln").setView(input).setPositiveButton("Prüfen",(d,w)->confirmPair(input.getText().toString())).setNegativeButton("Abbrechen",null).show();});
        Button manage=button("Geräte & Namen",false);root.addView(manage);manage.setOnClickListener(v->manageDevices());
        provider=button("Anbietererkennung erlauben (optional)",false);root.addView(provider);root.addView(text("Für den lokalen Vergleich erhält dein Notebook das Handymodell und bei erlaubter Anbietererkennung auch SIM-Anbieter und besuchtes Netz. Keine Seriennummer oder IMEI.",13,muted));providerStatus=text("",13,muted);root.addView(providerStatus);provider.setOnClickListener(v->requestProviderPermission());updateProviderStatus();
        root.addView(text("Diebstahlschutz",22,ink));
        guardStatus=text("Noch nicht verbunden",15,ink);guardSignal=text("Bluetooth-Signal wird hier angezeigt",13,muted);guardFeedback=text("Am Mac zuerst Fernsteuerung erlauben. Die Verbindung bleibt auch ohne Standortfreigabe aktiv.",12,muted);root.addView(guardStatus);root.addView(guardSignal);root.addView(guardFeedback);guardNotice=text("",14,ink);root.addView(guardNotice);
        autoBluetooth=new Switch(this);autoBluetooth.setText("Bluetooth automatisch verbinden");autoBluetooth.setChecked(getSharedPreferences("guard",0).getBoolean("autoReconnect",true));autoBluetooth.setTooltipText("Sucht das gekoppelte Notebook und verbindet nach Funkabbrüchen erneut. Standortfreigabe bleibt unabhängig.");root.addView(autoBluetooth);autoBluetooth.setOnCheckedChangeListener((toggle,on)->{getSharedPreferences("guard",0).edit().putBoolean("autoReconnect",on).apply();if(on)beginGuard();});connectGuard=button("Notebook-Verbindung starten",false);root.addView(connectGuard);connectGuard.setOnClickListener(v->{GuardService.feedback=GuardService.running?"Dienst läuft bereits · Bluetooth und Netzwerk werden laufend geprüft":"Verbindung wird gestartet …";beginGuard();render();});
        guardArm=button("Armen",true);root.addView(guardArm);guardArm.setOnClickListener(v->guardCommand(GuardService.armed?"disarm":"arm",GuardService.volume));
        Button alarm=alarmButton=button("Alarm am Notebook abspielen",false);root.addView(alarm);alarm.setOnClickListener(v->guardCommand("sound",GuardService.volume));
        Button silence=silenceButton=button("Alarm stoppen",false);root.addView(silence);silence.setOnClickListener(v->guardCommand("stop",GuardService.volume));
        volumeLabel=text("Alarm-Lautstärke am Notebook · noch nicht bestätigt",13,muted);root.addView(volumeLabel);volumeSlider=new SeekBar(this);volumeSlider.setMax(95);volumeSlider.setLayoutParams(new LinearLayout.LayoutParams(-1,dp(48)));root.addView(volumeSlider);volumeSlider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){public void onProgressChanged(SeekBar b,int p,boolean fromUser){if(fromUser)volumeLabel.setText("Alarm-Lautstärke · "+(p+5)+" % · Auswahl");}public void onStartTrackingTouch(SeekBar b){volumeDragging=true;}public void onStopTrackingTouch(SeekBar b){volumeDragging=false;guardCommand("volume",(b.getProgress()+5)/100.0);}});
        signalToggle=new Switch(this);signalToggle.setText("Bluetooth-Signal messen & anzeigen");signalToggle.setChecked(getSharedPreferences("guard",0).getBoolean("measureSignal",false));root.addView(signalToggle);
        searchToggle=new Switch(this);searchToggle.setText("Notebook wiederfinden · Suchhilfe");root.addView(searchToggle);
        signalView=new SignalView(this);root.addView(signalView,new LinearLayout.LayoutParams(-1,dp(360)));
        signalControls=new LinearLayout(this);signalControls.setOrientation(1);root.addView(signalControls);
        LinearLayout zoomRow=new LinearLayout(this);signalControls.addView(zoomRow);
        Button zoomIn=button("Zeit +",false),zoomOut=button("Zeit −",false),live=button("Live",false);
        for(Button control:new Button[]{zoomIn,zoomOut,live}){LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(48),1);lp.setMargins(dp(2),dp(8),dp(2),0);zoomRow.addView(control,lp);}
        zoomIn.setContentDescription("Zeitachse vergrößern");zoomOut.setContentDescription("Mehr Zeit anzeigen");live.setContentDescription("Zur aktuellen Bluetooth-Messung springen");
        zoomIn.setOnClickListener(v->signalView.zoom(2));zoomOut.setOnClickListener(v->signalView.zoom(.5));live.setOnClickListener(v->signalView.follow());
        signalControls.addView(text("Seitlich wischen: Verlauf verschieben. Zwei Finger: Zeit-Zoom. Doppeltippen oder Live: zur Gegenwart. Punkte und Abbrüche antippen für Details. Letzte 60 Minuten, nur im Arbeitsspeicher; ein App-Neustart löscht sie.",12,muted));
        searchPanel=new LinearLayout(this);searchPanel.setOrientation(1);root.addView(searchPanel);searchPanel.setVisibility(View.GONE);
        searchPanel.addView(text("Nur zum Wiederfinden: Vergleiche das Bluetooth-Signal an verschiedenen Stellen im Zug – wie wärmer/kälter. Für die normale Verbindung oder den Diebstahlschutz brauchst du diesen Modus nicht. Halte das Handy ähnlich und bleibe je Stelle etwa 10 Sekunden stehen. Merke einen Punkt mit Wagen/Tür als Namen, gehe weiter und vergleiche. Weniger negative dBm-Werte bedeuten stärkeres Signal; Taschen, Körper und Metall können täuschen. Keine Richtung, keine Entfernung und keine GPS-Ortung. Bei Bedarf lässt sich oben der Notebook-Alarm auslösen, wenn die Fernsteuerung verfügbar ist.",13,muted));
        searchComparison=text("Merke den ersten Vergleichspunkt, um weitere Stellen damit zu vergleichen.",14,ink);searchPanel.addView(searchComparison);
        markButton=button("Vergleichspunkt hier merken",false);searchPanel.addView(markButton);markButton.setOnClickListener(v->{
            long capturedNow=SystemClock.elapsedRealtime(),at=GuardService.lastRssi;int measured=GuardService.medianRssi;
            if(at==0||capturedNow-at>10000)return;
            EditText name=new EditText(this);name.setHint("z. B. Wagen 6 · vordere Tür");name.setSingleLine();name.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(60)});
            new AlertDialog.Builder(this).setTitle("Bluetooth-Vergleichspunkt").setMessage("Merkt die soeben gemessenen "+measured+" dBm im Diagramm. Benenne die Stelle selbst; es wird keine GPS-Position gespeichert.").setView(name).setPositiveButton("Merken",(dialog,which)->{GuardService.signalTimeline.mark(at,measured,name.getText().toString(),capturedNow);render();}).setNegativeButton("Abbrechen",null).show();
        });
        guardMarks=text("Noch keine Merkpunkte. Sie bleiben mit dem Verlauf bis zu 60 Minuten im Arbeitsspeicher.",12,muted);searchPanel.addView(guardMarks);
        signalToggle.setOnCheckedChangeListener((v,on)->{getSharedPreferences("guard",0).edit().putBoolean("measureSignal",on).apply();if(!on)searchToggle.setChecked(false);GuardService.measureSignal=on;render();});
        searchToggle.setOnCheckedChangeListener((v,on)->{if(on)signalToggle.setChecked(true);searchPanel.setVisibility(on?View.VISIBLE:View.GONE);render();});
        root.addView(text("Zusätzliche Signalabfragen nur bei eingeschalteter Anzeige und sichtbarer App. Die automatische Verbindung bleibt davon unabhängig aktiv. Starkes Signal: ab etwa −45 dBm; schwaches Signal: um −100 dBm.",12,muted));
        Button disconnect=disconnectButton=button("Notebook-Verbindung beenden",false);root.addView(disconnect);disconnect.setOnClickListener(v->{if(GuardService.armed){message("Diebstahlschutz ist armed","Disarme zuerst den Diebstahlschutz, damit du nicht unbemerkt den Kontakt verlierst.");return;}getSharedPreferences("guard",0).edit().putBoolean("autoReconnect",false).apply();autoBluetooth.setChecked(false);stopService(new Intent(this,GuardService.class));render();});
        root.addView(text("Diebstahlschutz bleibt bei Pause armed. Fahrtende disarmed. Zuklappen des Mac ist noch nicht abgesichert. Ein Funkabbruch allein löst am Mac keinen Alarm aus. Alarmbefehle benötigen eine bestätigte Verbindung. Bluetooth ist eine Suchhilfe, kein Entfernungsmesser.",12,muted));
        TextView privacy=text("Nur während deiner Freigabe werden Position, Messzeit, Genauigkeit und verfügbare Netzinformationen verschlüsselt an deinen gekoppelten Mac gesendet. Kein Konto. Kein Projektserver. Keine Telefonnummer oder Hardwarekennung. Dein Gerätename und eine zufällige RailNet-Kennung werden nur an gekoppelte Notebooks gesendet. Auf dem Handy wird kein Standortverlauf gespeichert. Der Standortdienst wartet ohne GPS-Abfragen, wenn keine Zugfahrt läuft. Bei laufender Fahrt sendet er auch mit gesperrtem Bildschirm.",12,muted);privacy.setPadding(0,dp(22),0,0);root.addView(privacy);
        root.addView(text("Eine laufende Freigabe bleibt als Benachrichtigung sichtbar. Dort kannst du sie jederzeit stoppen. Die Ortung verbraucht währenddessen zusätzlich Akku.",12,muted));
        setContentView(scroll);handleIntent(getIntent());
        if(getSharedPreferences("pairing",0).contains("config")&&checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED&&(Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)){readyLocationAttempted=true;begin();}

    }
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);handleIntent(i);}
    void handleIntent(Intent i){if(BuildConfig.DEBUG&&i.hasExtra("pairing")){try{String raw=new String(android.util.Base64.decode(i.getStringExtra("pairing"),android.util.Base64.DEFAULT),StandardCharsets.UTF_8);confirmPair(raw);}catch(Exception e){message("Kopplung fehlgeschlagen",e.getMessage());}i.removeExtra("pairing");}}
    void confirmPair(String raw){if(GuardService.running){message("Verbindung aktiv","Beende zuerst die Notebook-Verbindung, bevor du neu koppelst.");return;}try{Pairing p=new Pairing(raw);new AlertDialog.Builder(this).setTitle("Mit diesem Mac koppeln?").setMessage("Lokale Adresse: "+p.url+"\n\nZertifikat: "+p.pin.substring(0,16)+"…\n\nDie Freigabe startet erst, wenn du sie einschaltest.").setPositiveButton("Koppeln",(d,w)->{stopService(new Intent(this,LocationService.class));try{devices.pair(raw);render();}catch(Exception e){message("Kopplung fehlgeschlagen",e.getMessage());}}).setNegativeButton("Abbrechen",null).show();}catch(Exception e){message("Ungültige Kopplung",e.getMessage());}}
    void begin(){
        if(!getSharedPreferences("pairing",0).contains("config")){message("Zuerst koppeln","Scanne den QR-Code in der Mac-App oder füge den Kopplungstext ein.");return;}
        if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},20);return;}
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},21);return;}
        startForegroundService(new Intent(this,LocationService.class));handler.postDelayed(this::render,300);
    }
    @Override public void onRequestPermissionsResult(int req,String[] p,int[] g){super.onRequestPermissionsResult(req,p,g);if(req==22){updateProviderStatus();Toast.makeText(this,checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED?"Anbietererkennung erlaubt":"Nicht erlaubt · Standortfreigabe funktioniert weiterhin",Toast.LENGTH_LONG).show();}if(req==30||req==31){boolean granted=g.length>0;for(int result:g)granted&=result==PackageManager.PERMISSION_GRANTED;if(granted)beginGuard();else{GuardService.feedback="Berechtigung fehlt · in den Android-App-Einstellungen erlauben und erneut starten";render();}}if(req==20){if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED)begin();else message("Genauer Standort benötigt","Bitte erlaube den genauen Standort, damit die Zugposition sinnvoll auf der Karte angezeigt werden kann.");}if(req==21){if(checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)begin();else message("Sichtbare Freigabe","Bitte erlaube Benachrichtigungen, damit du die laufende Standortfreigabe auch bei gesperrtem Handy sehen und stoppen kannst.");}}
    void render(){if(status==null)return;
        long ackAge=SystemClock.elapsedRealtime()-GuardService.lastAck;boolean connected=GuardService.running&&GuardService.lastAck>0&&ackAge<12000,known=!GuardService.journeyPhase.equals("unknown"),idle=GuardService.journeyPhase.equals("idle"),paused=GuardService.journeyPhase.equals("paused");
        journeyTitle.setText(!connected?"Notebook nicht erreichbar":!known?"Notebook-App aktualisieren":idle?"Bereit für deine Zugfahrt":paused?"Zugfahrt pausiert":"Zugfahrt läuft");
        JourneyTiming timing=GuardService.journeyTiming;boolean showTime=known&&!idle&&timing.available();journeyDuration.setVisibility(showTime?View.VISIBLE:View.GONE);journeyStart.setVisibility(showTime?View.VISIBLE:View.GONE);if(showTime){String duration=JourneyTiming.duration(timing.elapsedMs(SystemClock.elapsedRealtime()));journeyDuration.setText(duration);journeyDuration.setContentDescription("Fahrtdauer inklusive Pausen: "+duration);journeyStart.setText("Start "+timing.startLabel()+" · inkl. Pausen"+(connected?"":"\nHochgerechnet · Notebook nicht erreichbar"));}
        journeyButton.setText(idle?"▶\nZugfahrt starten":"■\nZugfahrt beenden");journeyButton.setEnabled(connected&&known&&GuardService.allowed&&!GuardService.hasPendingCommand());journeyButton.setAlpha(journeyButton.isEnabled()?1f:.4f);
        journeyPause.setVisibility(idle||!known?View.GONE:View.VISIBLE);journeyPause.setText(paused?"▶ Fortsetzen":"Ⅱ Pause");journeyPause.setEnabled(journeyButton.isEnabled());
        journeyDetail.setText(!connected?"Keine bestätigte Verbindung. Fahrtsteuerung ist gesperrt; der letzte Zustand am Notebook bleibt bestehen.":idle?"Keine Aufnahme und keine Netztests. Das Notebook wartet sparsam auf den Start.":paused?"Aufnahme und Netztests pausiert. Diebstahlschutz unverändert.":"Aufzeichnung am Notebook aktiv · "+(LocationService.running?LocationService.status:"Für Handy-GPS unten Standortdienst aktivieren")+"\nDiebstahlschutz: "+(GuardService.armed?"ARMED":"DISARMED"));
if(SystemClock.elapsedRealtime()-providerCheckedAt>5000)updateProviderStatus();if(guardStatus!=null){guardStatus.setText(GuardService.running?GuardService.status:"Notebook-Verbindung aus");long now=SystemClock.elapsedRealtime();boolean ble=GuardService.lastBleAck>0&&now-GuardService.lastBleAck<12000,ip=GuardService.lastIPAck>0&&now-GuardService.lastIPAck<12000;guardSignal.setText("Bluetooth: "+(ble?"verbunden":GuardService.bleStatus)+"\nNetzwerk / Hotspot: "+(ip?"verbunden":GuardService.ipStatus)+(ble&&signalToggle.isChecked()?"\n"+(now-GuardService.lastRssi<10000?GuardService.signal:"Warte auf Bluetooth-Messung …"):""));connectGuard.setText(GuardService.running?"Verbindungsdienst läuft · Status prüfen":"Notebook-Verbindung starten");guardFeedback.setText(GuardService.feedback);guardNotice.setText(GuardService.notice);guardNotice.setVisibility(GuardService.notice.isEmpty()?View.GONE:View.VISIBLE);guardArm.setText(GuardService.armed?"Disarmen":"Armen");boolean reachable=GuardService.running&&(ble||ip),usable=reachable&&GuardService.allowed&&!GuardService.hasPendingCommand();
        guardArm.setEnabled(usable);alarmButton.setEnabled(usable&&GuardService.armed);silenceButton.setEnabled(usable&&GuardService.alarm);volumeSlider.setEnabled(usable);disconnectButton.setEnabled(GuardService.running&&!GuardService.armed);markButton.setEnabled(signalToggle.isChecked()&&ble&&GuardService.lastRssi>0&&now-GuardService.lastRssi<10000);for(View control:new View[]{guardArm,alarmButton,silenceButton,volumeSlider,disconnectButton,markButton})control.setAlpha(control.isEnabled()?1f:.38f);
        if(!volumeDragging&&!GuardService.hasPendingCommand()){volumeSlider.setProgress((int)Math.round(GuardService.volume*100)-5);volumeLabel.setText("Alarm am Notebook · "+Math.round(GuardService.volume*100)+" %"+(reachable?" · bestätigt":" · letzter bestätigter Stand"));}
        if(!reachable)guardFeedback.setText("Keine bestätigte Verbindung · Fernsteuerung derzeit nicht verfügbar. "+GuardService.feedback);else if(!GuardService.allowed)guardFeedback.setText("Fernsteuerung zuerst am Mac erlauben.");
        signalView.setVisibility(signalToggle.isChecked()?View.VISIBLE:View.GONE);signalControls.setVisibility(signalToggle.isChecked()?View.VISIBLE:View.GONE);
        SignalHistory.Snapshot history=GuardService.signalTimeline.snapshot(now);boolean fresh=signalToggle.isChecked()&&ble&&GuardService.lastRssi>0&&now-GuardService.lastRssi<10000;
        signalView.update(fresh?GuardService.medianRssi:-127,history,now);
        StringBuilder marks=new StringBuilder();for(SignalHistory.Mark m:history.marks){if(marks.length()>0)marks.append("\n");marks.append("M").append(m.number).append(" · ").append(m.label).append(" · ").append(m.dbm).append(" dBm");}
        guardMarks.setText(marks.length()>0?marks.toString():"Noch keine Merkpunkte. Sie bleiben mit dem Verlauf bis zu 60 Minuten im Arbeitsspeicher.");
        if(history.marks.isEmpty())searchComparison.setText("Merke den ersten Vergleichspunkt, um weitere Stellen damit zu vergleichen.");
        else{SignalHistory.Mark m=history.marks.get(history.marks.size()-1);int difference=GuardService.medianRssi-m.dbm;searchComparison.setText(fresh?(Math.abs(difference)<5?"Ähnlich stark":difference>0?"Stärker (+"+difference+" dB)":"Schwächer ("+difference+" dB)")+" als M"+m.number+" · "+m.label+". Vergleiche mehrere Stellen, bevor du Schlüsse ziehst.":"Vergleich pausiert · keine aktuelle Bluetooth-Messung.");}}status.setText(LocationService.running?LocationService.status:"Freigabe ausgeschaltet");detail.setText(LocationService.running?LocationService.detail:"Du entscheidest, wann dein Mac deinen Standort erhält.");start.setText(LocationService.running?"Standortdienst ausschalten":"Standortdienst aktivieren");destination.setText(devices.phoneName()+"\nGekoppeltes Notebook: "+devices.destination()+"\nKopplung bleibt auch ohne aktive Verbindung gespeichert.");}

    void requestProviderPermission(){
        boolean granted=checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED;
        boolean asked=getSharedPreferences("permissions",0).getBoolean("providerAsked",false);
        if(granted||(asked&&!shouldShowRequestPermissionRationale(Manifest.permission.READ_PHONE_STATE))){
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+getPackageName())));return;
        }
        getSharedPreferences("permissions",0).edit().putBoolean("providerAsked",true).apply();
        providerStatus.setText("Android-Berechtigung wird angefragt …");requestPermissions(new String[]{Manifest.permission.READ_PHONE_STATE},22);
    }
    void updateProviderStatus(){
        if(providerStatus==null)return;providerCheckedAt=SystemClock.elapsedRealtime();
        boolean granted=checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED;
        boolean blocked=getSharedPreferences("permissions",0).getBoolean("providerAsked",false)&&!shouldShowRequestPermissionRationale(Manifest.permission.READ_PHONE_STATE);
        provider.setText(granted?"Anbietererkennung · erlaubt ✓":blocked?"Anbietererkennung · Android-Einstellungen":"Anbietererkennung erlauben (optional)");
        provider.setTooltipText(granted?"Berechtigung ist erteilt. Tippen öffnet die Android-App-Einstellungen zum Ändern.":"Android fragt nach Telefonstatus. RailNet liest keine Telefonnummer, Anrufliste oder Gerätekennung.");
        if(!granted){providerStatus.setText("Nicht erlaubt. "+(blocked?"Zum Erlauben unter Android → Berechtigungen → Telefon wechseln. ":"")+"Standortfreigabe funktioniert auch ohne Anbietererkennung.");providerStatus.setTextColor(muted);return;}
        String result="Erlaubt · derzeit kein Mobilfunkanbieter verfügbar.";
        try{
            int id=android.telephony.SubscriptionManager.getActiveDataSubscriptionId();
            if(android.telephony.SubscriptionManager.isValidSubscriptionId(id)){
                android.telephony.TelephonyManager tm=getSystemService(android.telephony.TelephonyManager.class).createForSubscriptionId(id);
                String sim=tm.getSimOperatorName(),network=tm.getNetworkOperatorName();
                if(!sim.isEmpty()||!network.isEmpty())result="Erlaubt · aktive Daten-SIM: "+(sim.isEmpty()?network:sim)+(network.isEmpty()||network.equals(sim)?"":" · Netz: "+network)+".";
            }else result="Erlaubt · aktuell keine aktive Daten-SIM erkannt.";
        }catch(SecurityException e){result="Android meldet die Berechtigung als erteilt; Anbieterdaten sind derzeit nicht zugänglich.";}catch(Exception e){result="Erlaubt · Anbieter momentan nicht lesbar.";}
        providerStatus.setText(result+" Netzinformationen werden während der Standortfreigabe mitgesendet. Keine Telefonnummer oder Anrufdaten. Tippen oben: Berechtigung verwalten.");providerStatus.setTextColor(green);
    }

    void beginGuard(){
        if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},31);return;}
        if(!getSharedPreferences("pairing",0).contains("config")){message("Zuerst koppeln","Kopple dieses Notebook zuerst.");return;}
        if(Build.VERSION.SDK_INT>=31&&(checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)!=PackageManager.PERMISSION_GRANTED||checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)){requestPermissions(new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT},30);return;}
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},31);return;}
        try{GuardService.feedback="Verbindung startet · Bluetooth und lokales Netzwerk werden geprüft";startForegroundService(new Intent(this,GuardService.class));handler.postDelayed(this::render,300);}catch(Exception e){GuardService.feedback="Start nicht möglich: "+e.getMessage();message("Verbindung konnte nicht starten",GuardService.feedback);}
    }
    void journeyAction(String action){guardCommand("journey-"+action,GuardService.journeyRevision);}
    void guardCommand(String op,double volume){if(!GuardService.running){beginGuard();message("Verbindung startet","Warte auf eine bestätigte Verbindung und tippe dann erneut auf den gewünschten Befehl.");return;}startForegroundService(new Intent(this,GuardService.class).putExtra("op",op).putExtra("volume",volume));handler.postDelayed(this::render,100);}
    void editName(String title,String value,java.util.function.Consumer<String> save){EditText input=new EditText(this);input.setSingleLine();input.setText(value);input.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(60)});new AlertDialog.Builder(this).setTitle(title).setView(input).setPositiveButton("Speichern",(d,w)->{save.accept(input.getText().toString());render();if(devicesDialog!=null&&devicesDialog.isShowing()){devicesDialog.dismiss();manageDevices();}}).setNegativeButton("Abbrechen",null).show();}
    void manageDevices(){
        ScrollView scroll=new ScrollView(this);LinearLayout box=new LinearLayout(this);box.setOrientation(1);box.setPadding(dp(20),dp(10),dp(20),dp(20));scroll.addView(box);
        box.addView(text("Dieses Handy: "+devices.phoneName(),15,ink));Button phone=button("Handy umbenennen",false);box.addView(phone);phone.setOnClickListener(v->editName("Name dieses Handys",devices.phoneName(),s->devices.phoneName(s)));
        box.addView(text("Gekoppelte Notebooks",18,ink));
        org.json.JSONArray list=devices.all();if(list.length()==0)box.addView(text("Noch kein Notebook gekoppelt.",13,muted));
        for(int i=0;i<list.length();i++){final int index=i;try{org.json.JSONObject j=list.getJSONObject(i);String alias=j.optString("alias","Notebook");box.addView(text(alias+(devices.active(j)?" · ausgewählt":""),15,ink));box.addView(text(j.getString("url"),12,muted));Button rename=button("Umbenennen",false);box.addView(rename);rename.setOnClickListener(v->editName("Notebookname",alias,s->{try{devices.rename(index,s);}catch(Exception e){message("Fehler",e.getMessage());}}));if(!devices.active(j)){Button select=button("Dieses Notebook verwenden",false);box.addView(select);select.setOnClickListener(v->{if(GuardService.running){message("Verbindung aktiv","Disarmen und Notebook-Verbindung beenden, bevor du das Notebook wechselst.");return;}stopService(new Intent(this,LocationService.class));try{devices.select(index);render();message("Notebook ausgewählt","Starte die Standortfreigabe erneut. Deine Position wird nur an das ausgewählte Notebook gesendet.");}catch(Exception e){message("Fehler",e.getMessage());}});}}catch(Exception ignored){}}
        box.addView(text("Namen bleiben lokal. Änderungen an Notebooknamen hier gelten nur auf diesem Handy.",12,muted));
        devicesDialog=new AlertDialog.Builder(this).setTitle("RailNet · Geräte").setView(scroll).setPositiveButton("Fertig",null).show();
    }
    void showFirstStartPrivacy(){
        if(getSharedPreferences("privacy",0).getBoolean("communityInfoV2",false))return;
        new AlertDialog.Builder(this).setTitle("RailNet und deine Daten")
            .setMessage("Dein Handy sendet Standort und freigegebene Mobilfunkdaten an das gekoppelte Notebook. Die App auf dem Mac speichert Fahrt und Messwerte lokal. Dort wählst du Nur ansehen oder Mitmachen und legst fest, ob genaue Positionen, Handy-Modell oder Mobilfunknetz an den Community-Server gehen dürfen. Für Beiträge brauchst du eine Einladung.")
            .setCancelable(false).setPositiveButton("Verstanden",(dialog,which)->{
                getSharedPreferences("privacy",0).edit().putBoolean("communityInfoV2",true).apply();
            }).show();
    }
    void message(String title,String body){new AlertDialog.Builder(this).setTitle(title).setMessage(body).setPositiveButton("OK",null).show();}
    @Override protected void onResume(){super.onResume();showFirstStartPrivacy();updateProviderStatus();GuardService.uiVisible=true;GuardService.measureSignal=signalToggle.isChecked();handler.post(refresh);if(!autoAttempted&&!GuardService.running&&getSharedPreferences("pairing",0).contains("config")&&getSharedPreferences("guard",0).getBoolean("autoReconnect",true)){autoAttempted=true;beginGuard();}}
    @Override protected void onPause(){GuardService.uiVisible=false;handler.removeCallbacks(refresh);super.onPause();}
}
