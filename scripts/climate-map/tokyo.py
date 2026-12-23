import re,json,math
t=re.sub(r"\s+"," ",re.sub(r"<[^>]*>"," ",open("st/jma.html",encoding="utf-8").read())); o=[]
for m in range(1,13):
    q=re.search(rf" {m}月 (\d{{3,4}}\.\d.*?)(?= \d+月 | 年 )",t).group(1).split(); o.append([float(x) for x in (q[2],q[5],q[4],q[7],q[8],q[3])])
json.dump(o,open("st/tokyo.json","w")); [print(m+1,x) for m,x in enumerate(o)]   # rain, min, max, humidity, wind, mean
