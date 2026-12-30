package at.railposition.companion;
public class AddressRecoveryTest {
 public static void main(String[] args) {
    AddressRecovery r=new AddressRecovery();
    String old="https://10.60.81.86:48484",ip="10.121.186.86";
    for(String invalid:new String[]{"127.0.0.1","169.254.1.1","192.0.2.1","172.32.0.1","10.3.4.256","10.0.1.1:8000","10.0.1.1/path","10.0.01.1","10.0.0.1@example.com",""})
        assert !AddressRecovery.local(invalid):invalid;
    assert r.offer(ip,old,10000,9900)==null;
    String candidate=r.offer(ip,old,20000,9900);
    assert candidate.equals("https://10.121.186.86:48484");
    assert r.offer(ip,old,21000,0)==null;
    assert r.offer("192.168.3.2",old,22000,0)==null;
    assert !r.complete(candidate);
    assert r.offer(ip,old,23000,0)==null;
    assert r.offer(ip,old,34000,0).equals(candidate);
    assert r.complete(candidate);
    assert r.offer(ip,candidate,55000,0)==null;
    System.out.println("Address recovery passed");
 }
}
