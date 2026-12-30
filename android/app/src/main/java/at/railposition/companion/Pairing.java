package at.railposition.companion;

import org.json.JSONObject;
import java.net.URI;

final class Pairing {
    final String url,pin,token;
    private static final java.util.concurrent.ConcurrentMap<String,String> verified=new java.util.concurrent.ConcurrentHashMap<>();
    String endpoint(){return verified.getOrDefault(pin,url);}
    void verifiedAddress(String target){verified.put(pin,target);}
    Pairing(String raw) throws Exception {
        JSONObject j=new JSONObject(raw);
        if(j.getInt("v")!=1)throw new Exception("Nicht unterstützte Kopplung");
        url=j.getString("url");pin=j.getString("pin").toLowerCase();token=j.getString("token");
        URI uri=new URI(url);String host=uri.getHost();
        if(!"https".equals(uri.getScheme())||uri.getPort()!=48484||uri.getUserInfo()!=null||uri.getQuery()!=null||uri.getFragment()!=null||!(uri.getPath()==null||uri.getPath().isEmpty()))throw new Exception("Ungültige lokale Adresse");
        if(host==null||!host.matches("(10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|192\\.168\\.\\d{1,3}\\.\\d{1,3}|172\\.(1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}|127\\.0\\.0\\.1)"))throw new Exception("Nur lokale IPv4-Adressen erlaubt");
        for(String part:host.split("\\."))if(Integer.parseInt(part)>255)throw new Exception("Ungültige IP-Adresse");
        if(!pin.matches("[a-f0-9]{64}")||!token.matches("[a-f0-9]{64}"))throw new Exception("Ungültiger Kopplungsschlüssel");
    }
}
