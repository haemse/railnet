import unittest,tempfile,os
from server import Store,valid
class Tests(unittest.TestCase):
 def test_duplicate_idempotence_and_per_contributor_limits(self):
  import datetime
  with tempfile.TemporaryDirectory() as d:
   db=Store(os.path.join(d,'db'));s={'v':1,'id':'00000000-0000-0000-0000-000000000001','cell':'123:456','lat':48.1,'lon':16.2,'day':datetime.date.today().isoformat(),'source':'phone-hotspot','provider':'23201','kind':'poor','medianMs':1000,'p95Ms':2000,'failureRate':0,'speedKmh':100}
   self.assertTrue(valid(s));self.assertEqual(db.add('a'*64,[s]),[s['id']]);db.add('a'*64,[s]);s['id']='00000000-0000-0000-0000-000000000002';db.add('a'*64,[s]);c=db.coverage()['cells']['phone-hotspot|23201|123:456'];self.assertEqual(c['counts']['poor'],1)
   db.add('b'*64,[s]);self.assertEqual(db.coverage()['cells']['phone-hotspot|23201|123:456']['contributors'],2);s['kind']='excellent';self.assertFalse(valid(s))
if __name__=='__main__':unittest.main()
