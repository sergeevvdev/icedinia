"""Render original campaign additions in the workshop's side-view projection."""
from pathlib import Path
import json
import math
import re
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SPRITES = ROOT / "src/assets/sprites/campaign"
SPRITES.mkdir(exist_ok=True)
CATALOG = (ROOT / "src/game/campaign.js").read_text()
MODELS = re.findall(r"\['([A-Z]\d\d)','[^']+','(\w+)','#([\da-f]+)'", CATALOG)
ORIGINALS = {"N01","N03","C01","C03","F01","F02","F03","E01","E02","E03","B01","B02","S01","D01","U01"}
ZONES = "highsky atmosphere redplanet asteroids giant icegiant systemedge nearstar twins rainbow crystal cluster cometgarden blueabyss galaxy nebulasea unknown frontier".split()
DESIGN_SIZE = 192
SCALE = 4
PART_PIXELS = 480
GENERATED_DESIGNS = {"B02","C02","E04","F03"}
EXTRA_DESIGNS = {"N03","U01"}
OPTIONAL_ART = ROOT / "src/assets/art-references"

SILVER = (167,183,187)
GOLD = (224,170,93)
BLACK = (48,54,68)


def mix(a, b, weight):
    return tuple(int(x + (y-x)*weight) for x,y in zip(a,b))


def palette(hexcode):
    return tuple(int(hexcode[i:i+2],16) for i in range(0,6,2))


def shade(color, factor, gloss=0):
    lit = tuple(min(255, int(c*factor+gloss)) for c in color)
    return lit


class ModelDraw:
    """Work in the model's drawing coordinates on a supersampled canvas."""
    def __init__(self, image):
        self.image = image
        self.draw = ImageDraw.Draw(image)

    def coordinates(self, values):
        return tuple(self.coordinates(value) if isinstance(value, (tuple,list)) else round(value*SCALE) for value in values)

    def shape(self, method, xy, **kwargs):
        if "width" in kwargs:
            kwargs["width"] *= SCALE
        getattr(self.draw, method)(self.coordinates(xy), **kwargs)

    def ellipse(self, xy, **kwargs):
        self.shape("ellipse", xy, **kwargs)

    def polygon(self, xy, **kwargs):
        self.shape("polygon", xy, **kwargs)

    def line(self, xy, **kwargs):
        self.shape("line", xy, **kwargs)

    def arc(self, xy, start, end, **kwargs):
        self.shape("arc", xy, start=start, end=end, **kwargs)

    def rounded_rectangle(self, xy, radius, **kwargs):
        self.shape("rounded_rectangle", xy, radius=radius*SCALE, **kwargs)


def lathe(draw, profile, color, center=96):
    """Render a cylindrical surface at the actual sample resolution."""
    ys, radii = zip(*profile)
    left = max(0, math.floor((center-max(radii)-1)*SCALE))
    right = min(draw.image.width, math.ceil((center+max(radii)+1)*SCALE))
    top = max(0, math.floor(ys[0]*SCALE))
    bottom = min(draw.image.height, math.ceil((ys[-1]+.5)*SCALE))
    y = (np.arange(top,bottom,dtype=np.float32)+.5)/SCALE
    x = (np.arange(left,right,dtype=np.float32)+.5)/SCALE-center
    radius = np.interp(y,ys,radii).astype(np.float32)
    u = x[None,:]/np.maximum(.05,radius[:,None])
    normal = np.sqrt(np.maximum(0,1-u*u))
    surface = .49+.52*normal-.23*u
    gloss = 21*np.exp(-((u+.42)/.24)**2)+7*np.exp(-((u-.83)/.11)**2)
    rim = np.clip(np.minimum(y-ys[0],ys[-1]+.5-y)/2.5,0,1)
    surface *= .87+.13*rim[:,None]
    rgba = np.empty((*surface.shape,4),dtype=np.uint8)
    rgba[:,:,:3] = np.clip(surface[:,:,None]*np.asarray(color)+gloss[:,:,None],0,255)
    rgba[:,:,3] = np.clip((radius[:,None]-np.abs(x[None,:]))*SCALE+.5,0,1)*255
    draw.image.alpha_composite(Image.fromarray(rgba),(left,top))


def band(draw, y, width, color, height=8, center=96):
    lathe(draw,[(y,width-2),(y+2,width),(y+height-2,width),(y+height,width-2)],color,center)
    draw.arc((center-width,y-3,center+width,y+4),180,360,fill=shade(color,1.08,19),width=1)


def rivets(draw, points):
    for x,y in points:
        draw.ellipse((x-3,y-3,x+3,y+3),fill=(67,77,82),outline=(99,98,91),width=1)
        draw.ellipse((x-2,y-2,x+1,y+1),fill=(216,214,178))


def window(draw, box, color):
    x,y,x1,y1=box
    draw.ellipse((x-5,y-5,x1+5,y1+5),fill=BLACK,outline=(226,198,144),width=4)
    for yy in np.linspace(y,y1,(y1-y)*SCALE+1):
        gradient=mix(mix(color,(218,248,247),.43),mix(color,BLACK,.74),(yy-y)/(y1-y))
        dy=(yy-(y+y1)/2)/((y1-y)/2)
        r=(x1-x)/2*math.sqrt(max(0,1-dy*dy))
        draw.line(((x+x1)/2-r,yy,(x+x1)/2+r,yy),fill=gradient,width=1)
    draw.arc((x+3,y+3,x1-3,y1-3),192,310,fill=(242,255,244),width=3)


def crystal(draw, x, y, w, h, color):
    points=[(x,y-h),(x+w,y-h//2),(x+w//2,y+h),(x-w//2,y+h),(x-w,y-h//2)]
    draw.polygon(points,fill=shade(color,.66),outline=shade(color,.51),width=2)
    draw.polygon([points[0],points[1],(x,y+2),points[4]],fill=shade(color,1.12,12))
    draw.polygon([points[1],points[2],(x,y+2)],fill=shade(color,.9))
    draw.line((points[0],(x,y+2),points[3]),fill=shade(color,1.27,20),width=2)


def make_model(identifier, kind, color, level):
    image=Image.new("RGBA",(DESIGN_SIZE*SCALE,DESIGN_SIZE*SCALE))
    draw=ModelDraw(image)
    number=int(identifier[1:])
    metal=mix(color,SILVER,.63)
    trim=mix(color,GOLD,.67) if number%2 else metal
    if kind=="nose":
        top={2:34,3:24,4:7,5:14}[number]
        neck={2:39,3:22,4:17,5:29}[number]
        lathe(draw,[(top,2),(top+8,15),(77,neck),(132,69),(176,72)],color)
        if number==3:
            for x, tip in [(81,(72,8)),(96,(90,2)),(107,(122,8))]:
                draw.polygon([(x-8,43),tip,(x+9,35),(x+11,59)],fill=(102,165,94),outline=(67,111,59),width=2)
            for x,y,w in [(72,98,25),(103,119,38),(46,145,30),(109,155,35)]:
                draw.arc((x,y-8,x+w,y+13),18,166,fill=(178,82,39),width=2)
        if number==5:
            for x, direction in [(40,-1),(152,1)]:
                draw.polygon([(96,62),(x,110),(x+18*direction,171),(96,155)],fill=shade(color,.8),outline=GOLD,width=2)
            crystal(draw,96,123,12,24,(237,169,230))
        band(draw,166,73,trim,15)
        rivets(draw,[(59,173),(96,173),(132,173)])
    elif kind=="cabin":
        if number==4:
            lathe(draw,[(40,35),(54,53),(97,67),(144,65),(174,44)],color)
            lathe(draw,[(17,31),(27,47),(65,43),(83,32)],color,116)
            draw.ellipse((147,45,181,70),fill=(229,126,56),outline=(143,76,45),width=2)
            window(draw,(56,71,122,133),(134,197,200))
            draw.ellipse((125,31,135,42),fill=BLACK)
        else:
            lathe(draw,[(18,23),(26,45),(55,68),(100,73),(146,58),(175,42)],color)
            window(draw,(46,47,146,137),color)
            draw.line((96,50,96,129),fill=shade(metal,1.08),width=5)
        band(draw,171,47,trim,14)
    elif kind=="tank":
        if number==4:
            for c in [58,134]:
                lathe(draw,[(15,20),(26,36),(159,35),(178,23)],color,c)
                for y in [35,139,166]: band(draw,y,35,trim,12,c)
            draw.rounded_rectangle((76,44,116,146),8,fill=shade(metal,.61),outline=shade(metal,1.12),width=2)
        else:
            width={5:63,6:68,7:64,8:74}[number]
            lathe(draw,[(12,width-25),(24,width-9),(46,width),(151,width),(175,width-13),(181,width-25)],color)
            for y in ([25,61,103,145] if number==6 else [24,145]):
                band(draw,y,width+1,metal,12)
            if number==8:
                crystal(draw,96,95,24,43,(255,213,134))
            elif number==7:
                window(draw,(70,56,123,139),(192,142,230))
            else:
                draw.rounded_rectangle((66,65,123,133),12,fill=shade(color,.75),outline=shade(color,1.12,18),width=2)
                for k in range(4): draw.line((76,81+k*11,113,81+k*11),fill=shade(color,1.15,21),width=3)
        band(draw,177,49,trim,10)
    elif kind=="engine":
        upper={4:70,5:42,6:61,7:64,8:72,9:66}[number]
        foot={4:81,5:46,6:73,7:62,8:79,9:70}[number]
        lathe(draw,[(12,45),(24,upper),(76,upper-4),(119,upper-26)],color)
        lathe(draw,[(96,26),(110,39),(152,foot-10),(174,foot),(182,foot-3)],metal)
        band(draw,19,upper,trim,14)
        band(draw,166,foot,trim,12)
        draw.ellipse((98-foot,176,94+foot,189),fill=BLACK,outline=shade(color,1.2,15),width=3)
        if number==6:
            # Braided pipes and a bright plasma collar distinguish this engine even in the tray.
            for x in (37,155):
                draw.rounded_rectangle((x-9,38,x+9,134),8,fill=shade(metal,.72),outline=shade(metal,1.1,14),width=2)
                draw.line((x-3,46,x-3,127),fill=(160,231,241),width=3)
            window(draw,(71,51,121,94),(95,187,224))
        elif number==7:
            # A floating sphere between magnet rails, with a large, open contact ring.
            draw.rounded_rectangle((41,41,151,108),24,fill=(64,50,91),outline=(159,133,203),width=4)
            window(draw,(66,46,124,101),(140,106,210))
            for y in (46,100,124):
                draw.arc((34,y-7,158,y+14),8,171,fill=(197,168,236),width=5)
        elif number==8:
            # A cast gold star and three mica fins give the flagship its own profile.
            for x in (43,149):
                draw.polygon([(x-16,40),(x+12,55),(x+14,105),(x-10,134),(x-20,93)],
                             fill=(167,117,54),outline=(233,182,95),width=3)
            star=[(96+math.sin(i*math.pi/5)*(34 if i%2==0 else 17),
                   72-math.cos(i*math.pi/5)*(34 if i%2==0 else 17)) for i in range(10)]
            draw.polygon(star,fill=(255,217,129),outline=(165,107,48),width=3)
        elif number==9:
            crystal(draw,96,71,26,43,(111,219,244))
        else:
            for x in [65,96,127]:
                draw.rounded_rectangle((x-4,51,x+4,91),3,fill=mix(color,(231,248,244),.69),outline=shade(color,.5))
        if number in (6,7,9):
            band(draw,120,51,mix(color,(89,216,255),.58),8)
    elif kind=="boost":
        if number in (2,5):
            profile=[(10,27),(24,35),(48,26),(65,32),(75,64),(143,66),(161,44)]
        else:
            tip={3:42,4:24,6:8}[number]
            profile=[(9,8),(21,tip),(46,62),(131,67),(151,40),(167,30)]
        lathe(draw,profile,color)
        lathe(draw,[(145,30),(164,43),(179,53),(185,45)],metal)
        band(draw,108,66,trim,14)
        band(draw,173,53,trim,11)
        draw.ellipse((46,178,146,189),fill=BLACK,outline=shade(color,1.13),width=2)
        if number in (2,5):
            band(draw,39,28,metal,12)
            for x,y,r in [(81,83,8),(112,68,6),(117,103,10),(66,119,5)]:
                draw.ellipse((x-r,y-r,x+r,y+r),outline=(179,238,222),width=2)
        elif number==3:
            for y in (57,87):
                band(draw,y,62,(78,64,76),11)
            window(draw,(82,56,112,88),(247,177,71))
        else:
            draw.polygon([(107,53),(80,88),(98,88),(85,114),(117,76),(101,76)],fill=shade(color,1.16,31))
    elif kind=="fin":
        points={2:[(10,38),(91,48),(179,145),(32,164),(12,147)],
                3:[(8,33),(100,44),(184,109),(142,111),(160,158),(100,132),(66,172),(10,145)],
                4:[(8,26),(112,51),(171,107),(184,150),(103,140),(68,173),(8,149)],
                5:[(12,21),(120,44),(181,88),(182,145),(107,171),(9,139)]}[number]
        draw.polygon(points,fill=shade(color,.71),outline=shade(color,.54),width=3)
        draw.polygon([(15,40),(points[1][0],points[1][1]+6),(points[2][0]-8,points[2][1]+4),(38,120),(14,141)],
                     fill=shade(color,1.03),outline=shade(color,1.15,18),width=3)
        draw.line([(32,120),(113,105),(150,119)],fill=trim,width=5)
        band(draw,58,11,metal,79,21)
        rivets(draw,[(22,68),(22,119),(88,110)])
    elif kind=="joint":
        lathe(draw,[(69,69),(76,85),(118,85),(125,69)],color)
        for y in [71,116]: band(draw,y,86,trim,8)
        for x in (43,73,102,132,151):
            draw.rounded_rectangle((x-6,82,x+5,112),4,fill=shade(color,.58),outline=shade(color,1.15,8),width=2)
        if number>=3: draw.line((27,99,161,99),fill=mix(color,(221,253,250),.64),width=3)
    elif kind=="hull":
        lathe(draw,[(12,48),(30,70),(154,70),(178,50)],color)
        for y in ([24,52,80,108,136] if number==1 else [18,52,124,159]):
            band(draw,y,70,trim,11)
        if number in (2,3):
            draw.rounded_rectangle((57,68,135,126),9,fill=shade(color,.77),outline=shade(metal,1.25,8),width=3)
            rivets(draw,[(62,75),(130,75),(62,120),(130,120)])
        if number==1:
            # Pull tab and an embossed fish on the tiny metal can.
            draw.rounded_rectangle((57,67,135,125),11,fill=(227,169,100),outline=(248,207,139),width=2)
            draw.ellipse((74,81,111,108),fill=(111,155,160),outline=(57,83,94),width=2)
            draw.polygon([(104,95),(124,82),(124,110)],fill=(111,155,160),outline=(57,83,94),width=2)
            draw.ellipse((81,89,86,94),fill=(52,65,68))
            draw.ellipse((82,16,112,29),outline=(236,218,162),width=4)
        if number==4:
            crystal(draw,97,96,38,47,color)
            crystal(draw,54,111,12,22,mix(color,SILVER,.38))
        band(draw,172,49,metal,11)
    elif kind=="module":
        lathe(draw,[(17,51),(29,65),(146,65),(170,49)],color)
        band(draw,21,62,trim,13)
        band(draw,148,62,trim,14)
        accent=mix(color,(195,251,253),.55)
        if number==1:
            draw.rounded_rectangle((45,35,147,153),14,fill=(77,95,67),outline=trim,width=4)
            coil=[(96+42*math.cos(i*math.pi/19),45+i*.77) for i in range(137)]
            draw.line(coil,fill=(78,63,54),width=12)
            draw.line(coil,fill=(229,187,109),width=8)
        elif number in (3,4):
            draw.ellipse((30,46,160,139),fill=BLACK,outline=trim,width=6)
            draw.ellipse((40,54,150,131),outline=accent,width=8)
            draw.arc((43,52,148,132),190,280,fill=(236,255,254),width=4)
            if number==4: crystal(draw,95,95,16,44,accent)
        elif number==2:
            window(draw,(48,54,143,130),color)
            draw.line((65,103,83,83,98,103,124,74),fill=(220,250,169),width=6)
        else:
            crystal(draw,96,95,28,47,(248,213,111))

    if level>1:
        # Keep the outline and hard points stable and add visible hardware inside it.
        alpha=image.getchannel("A")
        overlay=Image.new("RGBA",image.size)
        tune=ModelDraw(overlay)
        level_trim=mix(trim,(236,223,174),.38)
        add_y={"nose":139,"cabin":139,"boost":43,"engine":43,"joint":100}.get(kind,143)
        band(tune,add_y,69,level_trim,7+level*2)
        for x in (51,72,97,120,143):
            tune.rounded_rectangle((x-4,add_y+2,x+3,add_y+9),2,fill=shade(level_trim,.76),outline=shade(level_trim,1.17))
        if level>=3:
            for x in [39,153]:
                tune.rounded_rectangle((x-9,69,x+9,129),7,fill=shade(metal,.82),outline=shade(metal,1.16,13),width=2)
                rivets(tune,[(x,75),(x,121)])
        if level>=4:
            shine=mix(color,(255,246,186),.65)
            for x in [52,141]:
                tune.rounded_rectangle((x-3,78,x+3,116),3,fill=shine)
        if level==5:
            for y in [121,131]:
                band(tune,y,70,mix(level_trim, (255,223,124),.30),5)
        image.paste(overlay,(0,0),Image.composite(overlay.getchannel("A"),Image.new("L",image.size),alpha))
    # Trim the transparent canvas so the geometry uses the full rendered outline.
    image=image.crop(image.getbbox())
    return fitted_part(image)


def fitted_part(image):
    scale=PART_PIXELS/max(image.size)
    size=tuple(round(length*scale) for length in image.size)
    return image.resize(size,Image.Resampling.LANCZOS)


def model_variants(image,kind,color):
    """Add hardware without altering the reference's silhouette or aspect ratio."""
    image=fitted_part(image.crop(image.getbbox()))
    yield image
    for level in range(2,6):
        result=image.copy()
        accent=mix(color,GOLD,.48)
        overlay=Image.new("RGBA",(DESIGN_SIZE*SCALE,DESIGN_SIZE*SCALE))
        tool=ModelDraw(overlay)
        position={"boost":114,"tank":142,"cabin":144,"engine":46}[kind]
        band(tool,position,61,accent,6+level*2)
        rivets(tool,[(59,position+6),(96,position+6),(133,position+6)])
        if level>=3:
            for x in (44,148):
                tool.rounded_rectangle((x-5,81,x+5,128),4,fill=SILVER,outline=shade(accent,.68),width=2)
        if level>=4:
            glow=mix(color,(217,247,247),.74)
            for x in (46,146):
                tool.rounded_rectangle((x-2,88,x+2,117),2,fill=glow)
        if level>=5:
            band(tool,position+16,60,mix(color,(244,219,139),.66),5)
        overlay=overlay.resize(image.size,Image.Resampling.LANCZOS)
        result.paste(overlay,(0,0),Image.composite(overlay.getchannel("A"),Image.new("L",image.size),image.getchannel("A")))
        yield result


def world(key, index):
    rng=random.Random(index+199)
    hue=[(104,195,231),(108,170,224),(224,117,72),(162,147,157),(232,181,113),(133,222,215),
         (100,103,188),(254,190,115),(209,171,148),(204,126,206),(107,225,230),(194,173,241),
         (117,193,255),(87,127,245),(199,161,233),(138,114,208),(160,202,240),(235,215,177)][index]
    texture_size=768
    image=Image.new("RGBA",(256*SCALE,256*SCALE))
    if index in (3,10):
        draw=ModelDraw(image)
        for j in range(8):
            x,y=rng.randint(43,218),rng.randint(44,211)
            crystal(draw,x,y,rng.randint(7,22),rng.randint(12,47),mix(hue,(223,236,230),j/15))
        return image.resize((texture_size,texture_size),Image.Resampling.LANCZOS)
    cloud=index in (9,11,12,13,14,15,16,17)
    grid=np.linspace(0,256,texture_size,endpoint=False,dtype=np.float32)
    radius=96 if cloud else 90
    px=(grid[None,:]-128)/radius
    py=(grid[:,None]-126)/radius
    distance=np.hypot(px,py)
    rgba=np.empty((texture_size,texture_size,4),dtype=np.uint8)
    if cloud:
        drift=np.sin(5.3*px+6*py)+.5*np.sin(11*px-8*py)+.3*np.sin(23*px+py*29)
        light=np.maximum(0,1-distance)**1.4
        alpha=np.clip((.54+.35*drift)*light*1.7,0,1)
        luminance=.8+light*.23+drift*.19
    else:
        z=np.sqrt(np.maximum(0,1-distance**2))
        light=np.maximum(.12,.79*z-.38*px-.37*py)
        bands=np.sin(18*py+np.sin(7*px)*.65+py**2*4)
        spectral=.14 if index in (2,4,5) else .045
        grain=np.sin(px*54)*np.sin(py*69)*.02
        luminance=.39+light*.67+spectral*bands+grain
        alpha=np.clip((1-distance)*radius*texture_size/256,0,1)
    rgba[:,:,:3]=np.clip(luminance[:,:,None]*hue+(17 if cloud else 12),0,255)
    rgba[:,:,3]=alpha*255
    image=Image.fromarray(rgba).resize((256*SCALE,256*SCALE),Image.Resampling.LANCZOS)
    if cloud or index in (6,7,8):
        draw=ModelDraw(image)
        for j in range(38 if cloud else 15):
            x,y=rng.randint(26,230),rng.randint(22,231)
            if math.hypot(x-128,y-128)>109: continue
            r=rng.choice([1,1,1,2,3])
            draw.ellipse((x-r,y-r,x+r,y+r),fill=(*mix(hue,(255,252,238),.8),210))
        if index in (7,8,14,17):
            for x,y,r in [(119,104,7),(171,151,5)] if index==8 else [(130,121,7)]:
                draw.line((x-15,y,x+15,y),fill=(*hue,147),width=2)
                draw.line((x,y-15,x,y+15),fill=(*hue,147),width=2)
                draw.ellipse((x-r,y-r,x+r,y+r),fill=(255,248,209,255))
    return image.resize((texture_size,texture_size),Image.Resampling.LANCZOS)

def tundra():
    rng=random.Random(822)
    width,height=1200,690
    image=Image.new("RGB",(width,height))
    draw=ImageDraw.Draw(image)
    for y in range(height):
        draw.line((0,y,width,y),fill=mix((13,31,64),(111,199,218),min(1,y/height*1.17)))
    for i in range(95):
        x,y=rng.randrange(width),rng.randrange(390)
        draw.ellipse((x,y,x+2,y+2),fill=(197,233,248))
    aurora=Image.new("RGBA",image.size)
    lights=ImageDraw.Draw(aurora)
    for i in range(58):
        points=[(x,200+49*math.sin(x/182)+27*math.sin(x/315)+i*2) for x in range(-10,width+15,8)]
        lights.line(points,fill=(72+i,220,172+i, max(0,105-int(abs(i-20)*3.3))),width=4)
    image=Image.alpha_composite(image.convert("RGBA"),aurora.filter(ImageFilter.GaussianBlur(8)))
    draw=ImageDraw.Draw(image)
    for band in range(3):
        base=487+band*51
        x=-38
        while x<width:
            span=rng.randrange(100,270)
            peak=(x+span*.43,base-rng.randrange(56,158))
            draw.polygon([(x,base+42),peak,(x+span,base+60),(x+span,height),(x,height)],
                         fill=mix((57,112,159),(154,219,239),band/3))
            draw.polygon([peak,(x+span*.11,base+38),(x+span*.51,base+12)],
                         fill=mix((160,221,238),(216,245,249),band/3))
            x+=int(span*.77)
    draw.polygon([(0,647),(412,595),(637,604),(990,575),(1200,617),(1200,690),(0,690)],fill=(180,232,244))
    draw.line((0,665,400,631,680,645,1040,599,1200,625),fill=(229,251,249),width=4)
    image.convert("RGB").save(SPRITES/"ldinia-surface.webp",quality=83)


def render_parts():
    for identifier,kind,hexcode in MODELS:
        if identifier in ORIGINALS and identifier not in EXTRA_DESIGNS|GENERATED_DESIGNS:
            continue
        reference=OPTIONAL_ART/f"{identifier.lower()}.webp"
        if identifier in GENERATED_DESIGNS and reference.exists():
            variants=model_variants(Image.open(reference).convert("RGBA"),kind,palette(hexcode))
        else:
            # Existing sheets remain available until their replacements are supplied.
            if identifier in GENERATED_DESIGNS and (identifier in ORIGINALS or identifier=="E04"):
                continue
            variants=(make_model(identifier,kind,palette(hexcode),level) for level in range(1,6))
        for level,image in enumerate(variants,1):
            image.save(SPRITES/f"{identifier.lower()}-{level}.webp",quality=90,method=4)


def write_manifest():
    paths={key:f"assets/sprites/campaign/{key}.webp" for key in [*ZONES,"ldinia-surface"]}
    for identifier,_,_ in MODELS:
        for level in range(1,6):
            key=f"{identifier.lower()}-{level}"
            if (SPRITES/f"{key}.webp").exists():
                paths[key]=f"assets/sprites/campaign/{key}.webp"
    js=ROOT/"src/assets/campaign-art.js"
    js.write_text("const campaignArtwork = {\n"+"".join(f"  '{key}':'{value}',\n" for key,value in paths.items())+"};\n","utf-8")


def write_sizes():
    source=ROOT/"src"
    asset_dir=source/"assets"
    sizes={}
    for manifest in ("assets.js","tuning-assets.js","campaign-art.js"):
        entries=re.findall(r"""['"]?([\w-]+)['"]?\s*:\s*'(assets/sprites/[^']+\.webp)'""",
                           (asset_dir/manifest).read_text(encoding="utf-8"))
        for key,path in entries:
            with Image.open(source/path) as image:
                sizes[key]=image.size
    rows="".join(f"  {json.dumps(key)}: {json.dumps(size)},\n" for key,size in sorted(sizes.items()))
    (asset_dir/"artwork-size.js").write_text("const artworkSize = {\n"+rows+"};\n",encoding="utf-8")


if __name__=="__main__":
    import sys
    if "--worlds" in sys.argv:
        for index,key in enumerate(ZONES):
            world(key,index).save(SPRITES/f"{key}.webp",quality=88)
        tundra()
    elif "--sizes" not in sys.argv:
        render_parts()
    write_manifest()
    write_sizes()
