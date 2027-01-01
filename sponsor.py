"""Stage a separate, time-limited direct sponsorship build. No network access."""
import json
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

ROOT=Path(__file__).resolve().parent


def stage(campaign, *, output=None):
    if not isinstance(campaign,dict) or set(campaign)!={'name','url','start','end','site'}:
        raise ValueError('Expected name, url, site, start and end only.')
    if not all(isinstance(value,str) for value in campaign.values()):
        raise ValueError('All fields must be text.')
    if not re.fullmatch(r"[\w .'&+\-]{1,40}",campaign['name']) or not campaign['name'].strip():
        raise ValueError('Use a short, plain sponsor name.')
    for field in ('url','site'):
        raw=campaign[field]
        u=urlsplit(raw)
        if (len(raw)>240 or u.scheme!='https' or not u.hostname or
            not re.fullmatch(r'[a-zA-Z0-9.-]+',u.netloc) or
            any(c.isspace() or c in '<>"\\' or ord(c)<32 for c in raw) or
            (field=='site' and raw!='https://'+u.hostname)):
            raise ValueError('Use HTTPS. Site must be the exact origin with no trailing slash.')
    for key in ('start','end'):
        if date.fromisoformat(campaign[key]).isoformat()!=campaign[key]:
            raise ValueError('Use UTC dates in YYYY-MM-DD format.')
    if campaign['start']>=campaign['end']:
        raise ValueError('The end date is exclusive and must follow the start date.')
    template=(ROOT/'docs/index.html').read_text(encoding='utf8')
    marker='/*SPONSOR*/null'
    if template.count(marker)!=1:
        raise RuntimeError('Rebuild the clean HTML before staging a sponsor.')
    data=json.dumps(campaign,ensure_ascii=True).replace('<','\\u003c')
    if output is None:output=ROOT/'target/sponsored/index.html'
    output.parent.mkdir(exist_ok=True,parents=True)
    output.write_text(template.replace(marker,data),encoding='utf8')
    return output


if __name__=='__main__':
    path=Path(sys.argv[1])
    print(stage(json.loads(path.read_text(encoding='utf8'))))
