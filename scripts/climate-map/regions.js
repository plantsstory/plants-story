// the countries of the climate pages: ISO code → names, page, Kew range codes. cc = the country codes of its specimens
module.exports=[
['EC','ecuador','エクアドル','Ecuador',['Ecuador'],['ECU']],['CO','colombia','コロンビア','Colombia',['Colombia'],['CLM']],['PE','peru','ペルー','Peru',['Peru'],['PER']],
['BO','bolivia','ボリビア','Bolivia',['Bolivia'],['BOL']],['BR','brazil','ブラジル','Brazil',['Brazil'],['BZC','BZE','BZL','BZN','BZS']],['VE','venezuela','ベネズエラ','Venezuela',['Venezuela'],['VEN','VNA']],
['GY','guyana','ガイアナ','Guyana',['Guyana'],['GUY']],['SR','suriname','スリナム','Suriname',['Suriname'],['SUR']],['GF','french-guiana','フランス領ギアナ','French Guiana',['France'],['FRG']],
['PY','paraguay','パラグアイ','Paraguay',['Paraguay'],['PAR']],['PA','panama','パナマ','Panama',['Panama'],['PAN']],['CR','costa-rica','コスタリカ','Costa Rica',['Costa Rica'],['COS']],
['NI','nicaragua','ニカラグア','Nicaragua',['Nicaragua'],['NIC']],['HN','honduras','ホンジュラス','Honduras',['Honduras'],['HON']],['SV','el-salvador','エルサルバドル','El Salvador',['El Salvador'],['ELS']],
['GT','guatemala','グアテマラ','Guatemala',['Guatemala'],['GUA']],['BZ','belize','ベリーズ','Belize',['Belize'],['BLZ']],['MX','mexico','メキシコ','Mexico',['Mexico'],['MXC','MXE','MXG','MXN','MXS','MXT']],
['CU','cuba','キューバ','Cuba',['Cuba'],['CUB']],['JM','jamaica','ジャマイカ','Jamaica',['Jamaica'],['JAM']],['DO','dominican-republic','ドミニカ共和国','Dominican Republic',['Dominican Republic'],['DOM']],['HT','haiti','ハイチ','Haiti',['Haiti'],['HAI']],
['PR','puerto-rico','プエルトリコ','Puerto Rico',['Puerto Rico'],['PUE']],['TT','trinidad-and-tobago','トリニダード・トバゴ','Trinidad and Tobago',['Trinidad and Tobago'],['TRT']],
['DM','dominica','ドミニカ国','Dominica',['Dominica'],['WIN']],['LC','saint-lucia','セントルシア','Saint Lucia',['Saint Lucia'],['WIN']],['GP','guadeloupe','グアドループ','Guadeloupe',['France'],['LEE']],['MQ','martinique','マルティニーク','Martinique',['France'],['WIN']],
['GD','grenada','グレナダ','Grenada',['Grenada'],['WIN']],['VC','saint-vincent','セントビンセント','Saint Vincent',['Saint Vincent and the Grenadines'],['WIN']],['MS','montserrat','モントセラト','Montserrat',['Montserrat'],['LEE']],['VG','bvi','英領バージン諸島','British Virgin Islands',['British Virgin Islands'],['LEE']],['VI','usvi','米領バージン諸島','US Virgin Islands',['United States Virgin Islands'],['LEE']]
].map(r=>({cc:r[0],slug:r[1],ja:r[2],en:r[3],admin:r[4],tdwg:r[5]}));
// the islands hold few checked specimens each: one page for all of them
const isl=['CU','JM','DO','HT','PR','TT','DM','LC','GP','MQ','GD','VC','MS','VG','VI'],all=module.exports;module.exports.pages=all.filter(g=>!isl.includes(g.cc)).map(g=>({...g,of:[g.cc]})).concat([{cc:'CAR',slug:'caribbean-islands',ja:'カリブ海の島々',en:'Caribbean islands',admin:all.filter(g=>isl.includes(g.cc)&&g.admin[0]!=='France').flatMap(g=>g.admin),of:isl}]);
