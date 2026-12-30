package at.railposition.companion;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.net.*;
import android.os.*;
import android.telephony.*;
import com.google.android.gms.location.*;
import org.json.JSONObject;
import org.json.JSONArray;
import javax.net.ssl.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.cert.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

public class LocationService extends Service {
    public static volatile boolean running=false;
    private volatile boolean tracking=false;
    public static volatile String status="Warte auf Standort",detail="";
    private FusedLocationProviderClient locationClient;
    private LocationCallback callback;
    private ScheduledExecutorService worker;
    private PowerManager.WakeLock wakeLock;
    private Pairing pairing;private final RadioSnapshot radio=new RadioSnapshot();
    private SSLSocketFactory sockets;
    private volatile HttpsURLConnection activeConnection;
    private AtomicReference<Fix> newest=new AtomicReference<>();
    private long sequence=0,acked=0,clockSyncElapsed=0,serverAnchor=0,localAnchor=0;
    private double clockUncertainty=0;
    private String sessionId=UUID.randomUUID().toString();
    private String clockEndpoint;
    private long sentCount=0,failures=0,startedElapsed=0,lastNotification=0;
    private final Handler main=new Handler(Looper.getMainLooper());
    private static class Fix { final Location location;final long seq; Fix(Location l,long s){location=new Location(l);seq=s;} }

    @Override public void onCreate(){super.onCreate();live=this;NotificationManager nm=getSystemService(NotificationManager.class);nm.createNotificationChannel(new NotificationChannel("location","Laufende Standortfreigabe",NotificationManager.IMPORTANCE_LOW));}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent!=null&&"STOP".equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
        if(running)return START_NOT_STICKY;
        try{
            pairing=new Pairing(getSharedPreferences("pairing",0).getString("config",""));
            if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED)throw new Exception("Genauer Standort fehlt");
            TrustManager[] trust={new X509TrustManager(){
                public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
                public void checkClientTrusted(X509Certificate[] c,String a)throws CertificateException{throw new CertificateException("Client-Zertifikate nicht unterstützt");}
                public void checkServerTrusted(X509Certificate[] chain,String auth)throws CertificateException{
                    if(chain.length==0)throw new CertificateException("Zertifikat fehlt");chain[0].checkValidity();
                    try{if(!MessageDigest.isEqual(hex(MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded())).getBytes(StandardCharsets.US_ASCII),pairing.pin.getBytes(StandardCharsets.US_ASCII)))throw new CertificateException("Mac-Zertifikat passt nicht zur Kopplung");}catch(GeneralSecurityException e){throw new CertificateException(e);}
                }
            }};
            SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,trust,new SecureRandom());sockets=ssl.getSocketFactory();
            running=true;startedElapsed=SystemClock.elapsedRealtime();status="Warte auf Standort";detail="Freigabe aktiv. Du kannst das Display sperren.";
            startForeground(41,notification(),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            wakeLock=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"RailNet:ActiveTrip");

            locationClient=LocationServices.getFusedLocationProviderClient(this);
            callback=new LocationCallback(){
                @Override public void onLocationResult(LocationResult result){for(Location l:result.getLocations()){if(l.hasAccuracy()){Fix prev=newest.get();if(prev==null||l.getElapsedRealtimeNanos()>prev.location.getElapsedRealtimeNanos())newest.set(new Fix(l,++sequence));}}}
                @Override public void onLocationAvailability(LocationAvailability a){if(!a.isLocationAvailable()&&newest.get()==null){status="Standort wird gesucht";detail="Am Fenster ist der Empfang oft besser. Standort am Handy einschalten.";}}
            };
            main.post(updateTracking);
            worker=Executors.newSingleThreadScheduledExecutor();worker.scheduleWithFixedDelay(this::tick,0,500,TimeUnit.MILLISECONDS);
        }catch(Exception e){status="Freigabe nicht gestartet";detail=e.getMessage();stopSelf();}
        return START_NOT_STICKY;
    }
    private static String hex(byte[] bytes){StringBuilder b=new StringBuilder();for(byte v:bytes)b.append(String.format(Locale.ROOT,"%02x",v));return b.toString();}
    private HttpsURLConnection open(String path)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new java.net.URL(pairing.endpoint()+path).openConnection();
        c.setSSLSocketFactory(sockets);
        // The paired certificate fingerprint authenticates this local peer; its IP may change.
        c.setHostnameVerifier((host,session)->{try{return MessageDigest.isEqual(hex(MessageDigest.getInstance("SHA-256").digest(session.getPeerCertificates()[0].getEncoded())).getBytes(StandardCharsets.US_ASCII),pairing.pin.getBytes(StandardCharsets.US_ASCII));}catch(Exception e){return false;}});
        c.setConnectTimeout(2500);c.setReadTimeout(2500);c.setInstanceFollowRedirects(false);c.setRequestProperty("Authorization","Bearer "+pairing.token);c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Cache-Control","no-store");activeConnection=c;return c;
    }
    private JSONObject read(HttpsURLConnection c)throws Exception{
        int code=c.getResponseCode();if(code!=200)throw new IOException(code==401?"Kopplung erneut bestätigen":code==409?"Dieses Handy in RailNet am Mac als Standortquelle auswählen":code==422?"Messzeit prüfen – Zeitabgleich wird erneuert":"Mac antwortet mit "+code);
        try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] buf=new byte[1024];int n;while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>8192)throw new IOException("Antwort zu groß");}return new JSONObject(out.toString("UTF-8"));}
    }
    private void syncClock()throws Exception{
        long before=SystemClock.elapsedRealtime();HttpsURLConnection c=open("/v1/clock");
        try{JSONObject r=read(c);long after=SystemClock.elapsedRealtime();localAnchor=(before+after)/2;serverAnchor=r.getLong("serverTimeMs");clockUncertainty=(after-before)/2.0;clockSyncElapsed=after;}finally{c.disconnect();activeConnection=null;}
    }
    private final Runnable updateTracking=new Runnable(){public void run(){if(!running)return;boolean wanted=GuardService.journeyPhase.equals("running");if(wanted!=tracking){tracking=wanted;newest.set(null);if(tracking){if(!wakeLock.isHeld())wakeLock.acquire();LocationRequest request=new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY,1000).setMinUpdateIntervalMillis(500).setMaxUpdateDelayMillis(0).setMaxUpdateAgeMillis(0).setWaitForAccurateLocation(true).build();try{locationClient.requestLocationUpdates(request,callback,Looper.getMainLooper()).addOnFailureListener(e->{status="Standort nicht verfügbar";detail=e.getMessage();});}catch(SecurityException e){status="Standortberechtigung fehlt";}status="Zugfahrt · Standort wird gesucht";detail="Positionen werden an dein Notebook gesendet.";}else{locationClient.removeLocationUpdates(callback);if(wakeLock.isHeld())wakeLock.release();status="Bereit · GPS pausiert";detail="Ohne laufende Zugfahrt keine Positionsabfragen.";}updateNotification();}else if(!wanted){status="Bereit · GPS pausiert";detail="Start der Zugfahrt am Handy oder Notebook.";}main.postDelayed(this,2000);}};
    private static volatile LocationService live;
    private volatile long lastIP, lastBluetooth;
    private volatile JSONObject radioNetwork;
    private volatile long radioTime;
    private long deliveredBle;
    private static void uuid(java.nio.ByteBuffer b,String value){
        UUID id=UUID.fromString(value);
        b.putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits());
    }
    // One GATT write. Fields are big endian, with optional serving-cell metadata.
    static byte[] bluetoothFix(long serverNow,boolean prefer,int room) throws Exception {
        LocationService s=live;
        if(s==null||!running||!s.tracking||!"running".equals(GuardService.journeyPhase))return null;
        long now=SystemClock.elapsedRealtime();
        if(!prefer&&s.lastIP>0&&now-s.lastIP<3500)return null;
        Fix f=s.newest.get();
        if(f==null||f.seq<=s.deliveredBle)return null;
        Location l=f.location;
        long age=Math.max(0,now-l.getElapsedRealtimeNanos()/1000000);
        if(age>15000)return null;
        java.nio.ByteBuffer b=java.nio.ByteBuffer.allocate(Math.min(room,212));
        b.putLong(GuardService.journeyRevision);
        uuid(b,new Devices(s).id());uuid(b,s.sessionId);
        b.putLong(f.seq).putLong(serverNow).putLong(l.getTime()).putInt((int)age);
        b.putDouble(l.getLatitude()).putDouble(l.getLongitude()).putFloat(l.getAccuracy());
        b.putFloat(l.hasSpeed()?l.getSpeed():-1).putFloat(l.hasBearing()?l.getBearing():-1);
        b.putFloat(l.hasAltitude()?(float)l.getAltitude():Float.NaN);
        b.put((byte)((Build.VERSION.SDK_INT>=31?l.isMock():l.isFromMockProvider())?1:0));
        JSONObject n=s.radioNetwork;
        if(n!=null&&now-s.radioTime<15000&&s.checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED){
            JSONObject r=n.optJSONObject("radio");
            JSONArray cells=r==null?null:r.optJSONArray("servingCells");
            JSONArray data=new JSONArray().put(n.optString("networkCode")).put(n.optBoolean("isRoaming"));
            if(cells!=null)for(int i=0;i<cells.length();i++){
                JSONObject c=cells.optJSONObject(i);
                if(c==null||!c.optBoolean("registered")||!c.has("ageMs")||!r.has("snapshotAgeMs"))continue;
                data.put(c.optString("rat")).put(c.optString("mcc")).put(c.optString("mnc"))
                    .put(c.opt("area")).put(c.opt("cellId")).put(c.opt("dbm"))
                    .put(c.optLong("ageMs",60000)+now-s.radioTime).put(r.optLong("snapshotAgeMs",60000)+now-s.radioTime);
                break;
            }
            // Optional tail, readable by older notebooks. Keep the serving cell first.
            int required=data.length();
            while(data.length()<10)data.put(JSONObject.NULL);
            data.put(n.optString("simCarrier")).put(n.optString("phoneModel")).put(n.optString("simCode"));
            byte[] extra=data.toString().getBytes(StandardCharsets.UTF_8);
            while(extra.length>b.remaining()&&data.length()>required){
                data.remove(data.length()-1);
                extra=data.toString().getBytes(StandardCharsets.UTF_8);
            }
            if(extra.length>b.remaining()){
                while(data.length()>2)data.remove(data.length()-1);
                extra=data.toString().getBytes(StandardCharsets.UTF_8);
            }
            if(extra.length<=b.remaining())b.put(extra);
        }
        return Arrays.copyOf(b.array(),b.position());
    }
    static void confirmBluetooth(long seq){
        LocationService s=live;
        if(s==null||!running||!s.tracking||seq<=0)return;
        s.deliveredBle=seq;
        s.lastBluetooth=SystemClock.elapsedRealtime();
        status="Handy-GPS · Bluetooth verbunden";
        detail="Position vom Mac bestätigt. Internetmessung über das Netz des Mac.";
        s.updateNotification();
    }
    private void tick(){if(!running||!tracking)return;
        try{
            if(SystemClock.elapsedRealtime()-radioTime>2000||radioNetwork==null){
                try{radioNetwork=network();radioTime=SystemClock.elapsedRealtime();}catch(Exception ignored){}
            }
            if(GuardService.preferBle&&lastBluetooth>0&&SystemClock.elapsedRealtime()-lastBluetooth<5500)return;
            String target=pairing.endpoint();
            if(!target.equals(clockEndpoint)||SystemClock.elapsedRealtime()-clockSyncElapsed>30000||clockSyncElapsed==0){syncClock();clockEndpoint=target;}
            Fix f=newest.get();if(f==null){saveDiagnostics(-1);return;}
            double age=(SystemClock.elapsedRealtimeNanos()-f.location.getElapsedRealtimeNanos())/1e6;
            if(age>15000){status="Kein frischer Standort";detail="Letzte Messung vor "+Math.round(age/1000)+" Sekunden. Es werden keine alten Positionen als live gesendet.";updateNotification();saveDiagnostics(age);return;}
            if(f.seq<=acked)return;
            Location l=f.location;JSONObject fix=new JSONObject();fix.put("lat",l.getLatitude());fix.put("lon",l.getLongitude());fix.put("accuracyM",l.getAccuracy());boolean msl=Build.VERSION.SDK_INT>=34&&l.hasMslAltitude();fix.put("altitudeM",msl?l.getMslAltitudeMeters():l.hasAltitude()?l.getAltitude():JSONObject.NULL);fix.put("altitudeReference",msl?"msl":"wgs84");fix.put("measuredAtMs",l.getTime());fix.put("ageAtSendMs",Math.max(0,age));fix.put("speedMps",l.hasSpeed()?l.getSpeed():JSONObject.NULL);fix.put("bearingDeg",l.hasBearing()?l.getBearing():JSONObject.NULL);fix.put("isMock",Build.VERSION.SDK_INT>=31?l.isMock():l.isFromMockProvider());
            JSONObject body=new JSONObject();body.put("v",1);body.put("sessionId",sessionId);body.put("seq",f.seq);body.put("fix",fix);body.put("network",radioNetwork);Devices devices=new Devices(this);JSONObject device=new JSONObject();device.put("id",devices.id());device.put("name",devices.phoneName());body.put("device",device);body.put("sentAtServerMs",serverAnchor+SystemClock.elapsedRealtime()-localAnchor);body.put("clockUncertaintyMs",clockUncertainty);
            if(!running||!tracking||!target.equals(pairing.endpoint()))return;
            HttpsURLConnection c=open("/v1/location");try{c.setRequestMethod("POST");c.setDoOutput(true);byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(bytes.length);try(OutputStream out=c.getOutputStream()){out.write(bytes);}boolean accepted=read(c).getBoolean("accepted");acked=f.seq;lastIP=SystemClock.elapsedRealtime();if(!accepted)return;sentCount++;}finally{c.disconnect();activeConnection=null;}
            status="Handy-GPS · lokales Netzwerk verbunden";detail=String.format(Locale.GERMAN,"Genauigkeit ca. %.0f m · %d Positionen gesendet\nDirekt über dein lokales Netzwerk.",l.getAccuracy(),sentCount);updateNotification();saveDiagnostics(age);
        }catch(Exception e){if(!running)return;failures++;clockSyncElapsed=0;if(lastBluetooth>0&&SystemClock.elapsedRealtime()-lastBluetooth<6000)return;Fix latest=newest.get();
            double age=latest==null?-1:(SystemClock.elapsedRealtimeNanos()-latest.location.getElapsedRealtimeNanos())/1e6;
            status=age>=0&&age<15000?"Standort da · Übertragung wartet":"Standortübertragung unterbrochen";
            boolean ble=GuardService.lastBleAck>0&&SystemClock.elapsedRealtime()-GuardService.lastBleAck<12000;
            detail=e instanceof SSLException?"Notebook-Zertifikat nicht bestätigt. Adresse wird geprüft.":e instanceof java.net.SocketException||e instanceof java.net.SocketTimeoutException?
                (ble?"Bluetooth-Ersatzweg wartet auf Bestätigung. ":"")+"Für IP-Übertragung den Mac mit dem Handy-Hotspot oder demselben WLAN verbinden.":e.getMessage();
            updateNotification();saveDiagnostics(age);}
    }
    private JSONObject network()throws Exception{
        JSONObject n=new JSONObject();n.put("phoneModel",Build.MANUFACTURER+" "+Build.MODEL);ConnectivityManager cm=getSystemService(ConnectivityManager.class);NetworkCapabilities caps=cm.getNetworkCapabilities(cm.getActiveNetwork());String transport=caps==null?"none":caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)?"vpn":caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)?"wifi":caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)?"cellular":"other";n.put("phoneTransport",transport);String underlying=transport;if(transport.equals("vpn")){boolean cell=false,wifi=false;for(Network network:cm.getAllNetworks()){NetworkCapabilities c=cm.getNetworkCapabilities(network);if(c==null||c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)||!c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED))continue;cell|=c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR);wifi|=c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI);}underlying=cell&&!wifi?"cellular":wifi&&!cell?"wifi":"unknown";}n.put("phoneUnderlyingTransport",underlying);n.put("attribution","unknown");
        if(checkSelfPermission(Manifest.permission.READ_PHONE_STATE)==PackageManager.PERMISSION_GRANTED){try{int id=SubscriptionManager.getActiveDataSubscriptionId();if(SubscriptionManager.isValidSubscriptionId(id)){TelephonyManager tm=getSystemService(TelephonyManager.class).createForSubscriptionId(id);n.put("simCarrier",tm.getSimOperatorName());n.put("simCode",tm.getSimOperator());n.put("visitedCarrier",tm.getNetworkOperatorName());n.put("networkCode",tm.getNetworkOperator());n.put("isRoaming",tm.isNetworkRoaming());n.put("attribution","active-data-subscription");try{n.put("radio",radio.read(this,tm));}catch(Exception ignored){}}}catch(SecurityException ignored){}}
        return n;
    }
    private Notification notification(){
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,LocationService.class).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent open=PendingIntent.getActivity(this,2,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this,"location").setContentTitle(tracking?"RailNet · Zugfahrt · Standort aktiv":"RailNet · Standort bereit · GPS pausiert").setContentText(status).setSmallIcon(R.drawable.railnet_notification).setOngoing(true).setContentIntent(open).addAction(new Notification.Action.Builder(null,"Freigabe stoppen",stop).build()).build();
    }
    private void updateNotification(){long now=SystemClock.elapsedRealtime();if(now-lastNotification>5000){getSystemService(NotificationManager.class).notify(41,notification());lastNotification=now;}}
    private void saveDiagnostics(double age){if(!BuildConfig.DEBUG)return;try{JSONObject d=new JSONObject();d.put("running",running);d.put("sent",sentCount);d.put("failures",failures);d.put("uptimeSeconds",(SystemClock.elapsedRealtime()-startedElapsed)/1000);d.put("fixAgeMs",age);d.put("status",status);d.put("detail",detail);d.put("updatedAtMs",System.currentTimeMillis());try(FileOutputStream out=openFileOutput("diagnostics.json",MODE_PRIVATE)){out.write(d.toString().getBytes(StandardCharsets.UTF_8));}}catch(Exception ignored){}}
    @Override public void onDestroy(){live=null;running=false;if(worker!=null)worker.shutdownNow();if(activeConnection!=null)activeConnection.disconnect();if(locationClient!=null&&callback!=null)locationClient.removeLocationUpdates(callback);if(wakeLock!=null&&wakeLock.isHeld())wakeLock.release();main.removeCallbacksAndMessages(null);newest.set(null);saveDiagnostics(-1);stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
    @Override public IBinder onBind(Intent i){return null;}
}
