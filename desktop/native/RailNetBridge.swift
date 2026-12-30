import Foundation
import CoreBluetooth
import AppKit
import CoreAudio
import IOKit
import IOKit.ps

func emit(_ data:[String:Any]) { if let d=try? JSONSerialization.data(withJSONObject:data),let s=String(data:d,encoding:.utf8){print(s);fflush(stdout)} }
let commandID=CBUUID(string:"a94b0002-b880-4320-9866-93f028e84452")
let statusID=CBUUID(string:"a94b0003-b880-4320-9866-93f028e84452")
class Bridge:NSObject,CBPeripheralManagerDelegate {
 var readSnapshots:[UUID:Data]=[:];var bluetoothEnabled=true;var manager:CBPeripheralManager!;var serviceID:CBUUID?;var status:CBMutableCharacteristic?;var payload=Data("{}".utf8);var sound:NSSound?;var volume:Float=0.25;var output:AudioDeviceID=0;var originalVolume:Float32?;var originalMute:UInt32?;var lastUSB:[String:String]=[:];var usbReady=false
 override init(){super.init();manager=CBPeripheralManager(delegate:self,queue:.main);Timer.scheduledTimer(withTimeInterval:0.25,repeats:true){_ in if self.sound != nil {self.enforceAudio()} };Timer.scheduledTimer(withTimeInterval:3,repeats:true){_ in self.hardware()}}
 func peripheralManagerDidUpdateState(_ p:CBPeripheralManager){emit(["type":"bluetooth","state":p.state.rawValue]);if p.state == .poweredOn {setup()}}
 func setup(){guard bluetoothEnabled,manager.state == .poweredOn,let id=serviceID else{return};manager.stopAdvertising();manager.removeAllServices();let service=CBMutableService(type:id,primary:true);let command=CBMutableCharacteristic(type:commandID,properties:[.write],value:nil,permissions:[.writeable]);status=CBMutableCharacteristic(type:statusID,properties:[.read,.notify],value:nil,permissions:[.readable]);service.characteristics=[command,status!];manager.add(service)}
 func peripheralManager(_ peripheral:CBPeripheralManager,didAdd service:CBService,error:Error?){if bluetoothEnabled,error==nil,let id=serviceID{peripheral.startAdvertising([CBAdvertisementDataServiceUUIDsKey:[id]]);}else{emit(["type":"error","message":"Bluetooth-Dienst nicht verfügbar"])} }
 func peripheralManagerDidStartAdvertising(_ peripheral:CBPeripheralManager,error:Error?){emit(["type":"advertising","ok":error==nil])}
 func peripheralManager(_ peripheral:CBPeripheralManager,didReceiveRead request:CBATTRequest){if request.offset==0{if readSnapshots.count>20{readSnapshots.removeAll()};readSnapshots[request.central.identifier]=payload};let snapshot=readSnapshots[request.central.identifier] ?? payload;guard request.characteristic.uuid==statusID,request.offset<=snapshot.count else{peripheral.respond(to:request,withResult:.invalidOffset);return};request.value=snapshot.subdata(in:request.offset..<snapshot.count);peripheral.respond(to:request,withResult:.success)}
 func peripheralManager(_ peripheral:CBPeripheralManager,didReceiveWrite requests:[CBATTRequest]){for request in requests {if request.characteristic.uuid==commandID,request.offset==0,let value=request.value,value.count<=1024,let s=String(data:value,encoding:.utf8){emit(["type":"command","value":s]);peripheral.respond(to:request,withResult:.success)}else{peripheral.respond(to:request,withResult:.invalidAttributeValueLength)}}}
 func setStatus(_ text:String){payload=Data(text.utf8);if let status=status {manager.updateValue(Data("changed".utf8),for:status,onSubscribedCentrals:nil)}}
 func address(_ selector:AudioObjectPropertySelector)->AudioObjectPropertyAddress {return AudioObjectPropertyAddress(mSelector:selector,mScope:kAudioDevicePropertyScopeOutput,mElement:kAudioObjectPropertyElementMain)}
 func findSpeaker()->(AudioDeviceID,String)? {
  var p=AudioObjectPropertyAddress(mSelector:kAudioHardwarePropertyDevices,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain);var size:UInt32=0
  guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject),&p,0,nil,&size)==noErr else{return nil};var devices=[AudioDeviceID](repeating:0,count:Int(size)/MemoryLayout<AudioDeviceID>.size);guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject),&p,0,nil,&size,&devices)==noErr else{return nil}
  for id in devices {var transport:UInt32=0;var n=UInt32(MemoryLayout<UInt32>.size);var t=AudioObjectPropertyAddress(mSelector:kAudioDevicePropertyTransportType,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain);guard AudioObjectGetPropertyData(id,&t,0,nil,&n,&transport)==noErr,transport==kAudioDeviceTransportTypeBuiltIn else{continue}
   var streams=address(kAudioDevicePropertyStreams),streamSize:UInt32=0;guard AudioObjectGetPropertyDataSize(id,&streams,0,nil,&streamSize)==noErr,streamSize>0 else{continue}
   var uid:Unmanaged<CFString>?=nil;var u=AudioObjectPropertyAddress(mSelector:kAudioDevicePropertyDeviceUID,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain);n=UInt32(MemoryLayout<Unmanaged<CFString>?>.size);if AudioObjectGetPropertyData(id,&u,0,nil,&n,&uid)==noErr,let uid=uid{return(id,uid.takeRetainedValue() as String)}
  };return nil
 }
 func getVolume()->Float32?{var p=address(kAudioDevicePropertyVolumeScalar),v:Float32=0,n=UInt32(MemoryLayout<Float32>.size);return AudioObjectGetPropertyData(output,&p,0,nil,&n,&v)==noErr ? v:nil}
 func getMute()->UInt32?{var p=address(kAudioDevicePropertyMute),v:UInt32=0,n=UInt32(MemoryLayout<UInt32>.size);return AudioObjectGetPropertyData(output,&p,0,nil,&n,&v)==noErr ? v:nil}
 func setVolume(_ v:Float32){var p=address(kAudioDevicePropertyVolumeScalar),x=v;AudioObjectSetPropertyData(output,&p,0,nil,UInt32(MemoryLayout<Float32>.size),&x)}
 func setMute(_ v:UInt32){var p=address(kAudioDevicePropertyMute),x=v;AudioObjectSetPropertyData(output,&p,0,nil,UInt32(MemoryLayout<UInt32>.size),&x)}
 func enforceAudio(){setMute(0);setVolume(volume)}
 func alarm(_ on:Bool,_ file:String?){if !on {sound?.stop();sound=nil;if let v=originalVolume{setVolume(v)};if let m=originalMute{setMute(m)};originalVolume=nil;originalMute=nil;emit(["type":"audio","playing":false]);return}
  guard sound==nil else{enforceAudio();emit(["type":"audio","playing":true]);return};guard let (device,uid)=findSpeaker(),let file=file,let audio=NSSound(contentsOfFile:file,byReference:false) else{emit(["type":"audio","playing":false,"error":"Interner Lautsprecher nicht verfügbar"]);return};output=device;originalVolume=getVolume();originalMute=getMute();audio.playbackDeviceIdentifier=uid;audio.loops=true;audio.volume=1;enforceAudio();if audio.play(){sound=audio;emit(["type":"audio","playing":true,"muteProtection":originalVolume != nil && originalMute != nil])}else{alarm(false,nil);emit(["type":"error","message":"Alarm konnte nicht starten"])}
 }
 func hardware(){
  var usb:[String:String]=[:],iterator:io_iterator_t=0
  if IOServiceGetMatchingServices(kIOMainPortDefault,IOServiceMatching("IOUSBHostDevice"),&iterator)==KERN_SUCCESS {var device=IOIteratorNext(iterator);while device != 0 {var id:UInt64=0;IORegistryEntryGetRegistryEntryID(device,&id);let name=IORegistryEntryCreateCFProperty(device,"USB Product Name" as CFString,kCFAllocatorDefault,0)?.takeRetainedValue() as? String ?? "USB-Gerät";usb[String(id)]=name;IOObjectRelease(device);device=IOIteratorNext(iterator)};IOObjectRelease(iterator)}
  let removed=usbReady ? lastUSB.filter{usb[$0.key]==nil}.map{["id":$0.key,"name":$0.value]}:[];lastUSB=usb;usbReady=true
  var power="unknown";if let info=IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),let type=IOPSGetProvidingPowerSourceType(info)?.takeUnretainedValue(){power=type as String}
  emit(["type":"hardware","power":power,"usb":usb.map{["id":$0.key,"name":$0.value]},"removed":removed])
 }
 func input(_ object:[String:Any]){switch object["op"] as? String {
  case "setup":if let s=object["service"] as? String{serviceID=CBUUID(string:s);setup()}
  case "bluetooth":bluetoothEnabled=object["enabled"] as? Bool ?? true;if bluetoothEnabled{setup()}else{manager.stopAdvertising();manager.removeAllServices();emit(["type":"bluetooth","state":0])}
  case "status":if let s=object["value"] as? String{setStatus(s)}
  case "audio":volume=Float(max(0.05,min(1,object["volume"] as? Double ?? 0.25)));alarm(object["on"] as? Bool ?? false,object["file"] as? String)
  case "quit":alarm(false,nil);manager.stopAdvertising();exit(0)
  default:break
 }}
}
let bridge=Bridge()
DispatchQueue.global().async{while let line=readLine(){if let d=line.data(using:.utf8),let obj=(try? JSONSerialization.jsonObject(with:d)) as? [String:Any]{DispatchQueue.main.async{bridge.input(obj)}}};DispatchQueue.main.async{bridge.alarm(false,nil);exit(0)}}
RunLoop.main.run()
