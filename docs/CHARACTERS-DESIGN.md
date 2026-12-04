# دليل تصميم الشخصيات البصري — Arena Cards (Design Bible)

الهدف من الوثيقة دي: أي modeller ياخدها ويبني الـ 13 وحدة من غير ما يسأل سؤال واحد.
القاعدة الحاكمة (من HANDOFF): أحمد بيحكم من لقطة موبايل في أول ثانيتين — والشخصية اللي ما تتعرفش من ظلها ما تتبنيش.
المرجع الحركي: `SKILLS-SYSTEM.md` (العائلات F1–F5 وأسماء العظام القياسية). الأرقام من `CARDS` في `src/units.js`.

---

## 1) دليل الأسلوب العام — Global Style Guide

**الأسلوب:** Stylized realism — واقعية مبسّطة: نسب بشرية مضغوطة شوية (رأس ~1/5.5 من الطول بدل 1/7.5، أكتاف أعرض من الواقع بـ 15-20%)، أسطح نظيفة، وتفاصيل قليلة كبيرة بدل تفاصيل كتيرة صغيرة. لا كرتون مسطّح ولا واقعية فوتوغرافية.

**حجم القراءة الفعلي:** الشخصية على شاشة 390px طولها بين **85 و160 px** (knight ‏86، giant ‏160). كل قرار تصميم يتاخد على الحجم ده، مش على الـ viewport الكبير.

**قاعدة الظل أولًا (Silhouette-First):**
- كل شخصية لها **قطعة ظل واحدة كبيرة** (Big Silhouette Piece) — شكل واحد ضخم يتعرف من الظل الأسود الصافي على بعد الميدان كله.
- اختبار إلزامي قبل أي modelling: الظل الأسود للشخصية جنب ظلال باقي الـ 12 — لو اتلخبطت مع أي واحدة، التصميم مرفوض ويرجع.
- الظل ييجي من **العرض والامتداد** (كتف، جناح، رمح أفقي، عباءة) مش من الزخرفة السطحية.

**بنية القيم (Value Structure) — 3 قيم بس لكل شخصية:**
- **Dark (~30%):** الجزء السفلي والداخلي — بنطلون، ظل العباءة، حذاء. يثبّت الشخصية على الأرض.
- **Mid (~50%):** لون الشخصية الأساسي (Main) — الجذع والكتلة الكبيرة. ده لون هويتها.
- **Light (~20%):** أعلى نقطة — خوذة، كتف، طرف سلاح. عين اللاعب تروح له الأول.
- ممنوع قيمة رابعة وممنوع تدرّجات متقاربة: من مسافة اللعب، قيمتين قريبين بيذوبوا في كتلة بني واحدة (دي مشكلة الازدحام الحالية الموثّقة في HANDOFF §5).

**لغة لون الفريق (Team Colour Language):**
- فريق اللاعب أزرق `#2E6BFF`، فريق العدو أحمر `#FF3B30` — لون الفريق **إشارة** مش صبغة.
- بيظهر حصرًا في: وشاح/شريط صدر، وجه الدرع أو شريطته، ريشة خوذة، راية صغيرة على الظهر، أو حافة قطعة الظل — **مساحة 5-10% كحد أقصى** من جسم الشخصية.
- ممنوع يلمس: لون الهوية الأساسي، الجلد، السلاح، أو قطعة الظل نفسها (لون الفريق يكون *على* القطعة كشريط، لا لون القطعة).
- الغرض: اللاعب يفرّق «بتاعي من بتاعهم» في ربع ثانية من غير ما الشخصيات تخسر هويتها — نسخة العدو من الفارس لازم تبقى نفس الفارس، مش فارس أحمر.

**المحظورات (Banned) — من دروس المشروع نفسه:**
1. ❌ موديل جندي CC0 واحد مشترك بصبغات مختلفة — ده الوضع الحالي وهو سبب المشكلة أصلًا.
2. ❌ ستايل مكعبات/ألعاب (blocky toy) — مرفوض صراحة من أحمد.
3. ❌ أي تفصيلة أصغر من ~6px على حجم اللعب (أزرار، نقوش، ملامح وش دقيقة) — بتموت في المسافة وبتوسّخ الظل.
4. ❌ هندسة زائدة بارزة بلا وظيفة (زي الخشبة اللي طالعة من كتف العملاق في الموديل الحالي) — أي بروز لازم يكون مقصودًا ومكتوبًا في بطاقة الشخصية.
5. ❌ وشوش مرسومة بتكستشر فوتوغرافي على هندسة بسيطة (تجربة الفارس الحالية: غامق وموحّل) — الوش يُلمَّح بظل الخوذة/القناع، لا يُرسم.
6. ❌ لوحة ألوان كلها بني/رمادي متقاربة — كل شخصية لها لون هوية مشبّع واحد على الأقل يتعرف من بعيد.

**خامات مسموحة ومقصودة:** معدن مصقول (plate) · معدن مطفي مخدوش (iron) · جلد · قماش ثقيل (عباءة/روب) · فراء · عظم/قرن · بلّور/جليد · ريش. كل شخصية خامة بطلة واحدة + خامة مساعدة كحد أقصى.

---

## 2) بطاقات تصميم الـ 13 وحدة

صيغة البطاقة: العائلة والريغ — الظل في جملة — النِّسب — اللوحة (Main / Accent / Metal-or-Cloth) — قطعة الظل — السلاح — الخامات — موضع لون الفريق — برومبت الرسم المفهومي.

---

### ⚔️ 1. knight — الفارس · F1 melee_heavy

- **الظل:** خوذة بقمة مسطّحة + درع صليبي طويل يتدلّى لحد الركبة على الجنب الشمال — «برج صغير ماشي بسيف».
- **النِّسب مقابل ريغ F1:** الريغ القياسي كما هو (مرجع العائلة)، أكتاف +10%، وقفة مستقيمة تمامًا — هو «المعيار» اللي الباقيين بيتحرفوا عنه.
- **اللوحة:** Main `#4A7BD8` (أزرق فولاذي — لون الكارت) · Accent `#D8B45A` (ذهبي باهت للحواف) · Metal `#B9C2CC` (plate مصقول فاتح).
- **قطعة الظل:** الدرع الطويل (kite shield) — أكبر من أي درع تاني في اللعبة وحوافه السفلية مدببة.
- **السلاح:** سيف مستقيم عريض النصل بقبضة صليبية بسيطة — طوله لحد الركبة، بلا زخرفة.
- **الخامات:** plate مصقول (بطلة) + قماش وشاح تحت الدرع.
- **لون الفريق:** وشاح الرقبة + شريط أفقي على وجه الدرع.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a disciplined human knight in polished steel plate armor, tall kite shield with pointed bottom reaching his knee, straight broad sword, flat-topped helmet, blue-steel and pale gold color scheme, chunky readable proportions, head one fifth of total height, clean surfaces, no small details, mobile game character design, Clash Royale inspired readability, not cartoonish, not blocky
```

### 🏹 2. archers — الرماة (×2) · F3 ranged_bow

- **الظل:** قوس طويل مقوّس فوق الرأس كالهلال + جعبة سهام بارزة قطريًا من الظهر — «هلال فوق كتف».
- **النِّسب مقابل ريغ F3:** أنحف من الريغ بـ 10%، ذراع الشدّ أطول نسبيًا، وقفة جانبية خفيفة (الجسم مائل 15° كأنه جاهز يرمي).
- **اللوحة:** Main `#56C27A` (أخضر غابة) · Accent `#8A5A2B` (بني جلد القوس) · Cloth `#3E6B4F` (قماش غامق للعباءة القصيرة).
- **قطعة الظل:** القوس الطويل نفسه — قوسه أطول من جسمه تقريبًا ويتقوّس فوق خوذته.
- **السلاح:** قوس طويل (longbow) خشبي + جعبة جلد فيها 3 سهام برؤوس فاتحة تُقرأ كنقاط ضوء.
- **الخامات:** جلد (بطلة) + قماش خفيف.
- **لون الفريق:** رباط ذراع الرماية + شريط على الجعبة.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a lean human archer in green leather armor and short cloak, an oversized longbow curving above his head like a crescent, quiver with three arrows angled across his back, forest green and brown leather palette, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🗿 3. giant — العملاق · F1 melee_heavy

- **الظل:** كتلة عريضة منخفضة الثقل: كتفان عريضان جدًا ورأس صغير غارق بينهم + قبضة واحدة ضخمة تتدلّى لحد الركبة — «جبل بقبضة».
- **النِّسب مقابل ريغ F1:** عرض ×1.6، رأس −25%، ذراعان أطول (القبضة عند الركبة)، رجلان قصيرتان متباعدتان، scale الكارت 1.7 كما هو.
- **اللوحة:** Main `#B9854F` (جلد مسمّر/ترابي — لون الكارت) · Accent `#5A4632` (حزام وحمّالات جلد غامقة) · Cloth `#7A6A52` (قماش خشن ممزق الحواف).
- **قطعة الظل:** الكتفان العريضان ككتلة واحدة + القبضة الضخمة — ممنوع أي بروز عشوائي من الكتف (درس الخشبة).
- **السلاح:** لا سلاح — قبضتاه هما السلاح (مهارته هبد ومسح بالذراع حسب SKILLS). مفاصل أصابع معزّزة بشرائط جلد.
- **الخامات:** جلد سميك/عضل (بطلة) + قماش خشن.
- **لون الفريق:** حمّالة صدر جلدية واحدة عريضة بلون الفريق — أكبر موضع لون فريق في اللعبة لأنه أكبر جسم.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a massive bare-handed giant, extremely wide shoulders with a small head sunk between them, one huge fist hanging down to his knee, short thick legs, sun-tanned skin, rough torn cloth and dark leather straps, earthy tan and brown palette, no weapons, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🧙 4. wizard — الساحر · F4 caster

- **الظل:** مثلث عمودي طويل: قبعة مدببة عالية تنحني طرفها + عباءة واسعة تنفتح لتحت — «برج قماش بقمة منحنية».
- **النِّسب مقابل ريغ F4:** الريغ القياسي + طول +8% من القبعة وحدها، كتفان ضيّقان، وقفة منتصبة فخمة.
- **اللوحة:** Main `#7A3FA0` (بنفسجي عميق — من لون الكارت) · Accent `#C04AD8` (وردي طاقي متوهج عند اليد والعصا) · Cloth `#4A2566` (عباءة أغمق من الأساسي بدرجتين).
- **قطعة الظل:** القبعة المدببة المنحنية — أعلى قبعة في اللعبة وانحناؤها عكس اتجاه قبعة الصقيع (قسم الاتساق).
- **السلاح:** عصا طويلة مستقيمة تعلوها بلّورة وردية متوهجة أكبر من قبضته.
- **الخامات:** قماش ثقيل (بطلة) + بلّور متوهج.
- **لون الفريق:** حزام الخصر + شريط حافة العباءة السفلية.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a tall proud wizard in a deep purple robe flaring at the bottom, very tall pointed hat with a bent tip, long straight staff topped with a glowing pink crystal, deep violet and magenta palette, vertical triangular silhouette, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 👺 5. goblins — العفاريت (×3) · F2 melee_agile

- **الظل:** جسم صغير منخفض بأذنين طويلتين مدببتين تطلعان أفقيًا + خنجر مرفوع فوق الرأس — «رأس بأذنين كالخناجر».
- **النِّسب مقابل ريغ F2:** scale الكارت 0.7، رأس +30% (أكبر رأس نسبيًا في اللعبة)، ذراعان طويلتان لجسمه، انحناء أمامي دائم.
- **اللوحة:** Main `#7ED23F` (أخضر ليموني — جلد، لون الكارت) · Accent `#E0643A` (برتقالي صدئ للملابس) · Cloth `#5A4632` (جلد/قماش ممزق بني).
- **قطعة الظل:** الأذنان الأفقيتان الطويلتان — بصمته اللي مستحيل تتلخبط مع حد (الوحيد بلا خوذة ولا قبعة ولا غطاء).
- **السلاح:** خنجر قصير معقوف في كل يد (الرئيسي مرفوع في الـ idle كما في مهارته).
- **الخامات:** جلد عارٍ (بطلة) + خرق قماش.
- **لون الفريق:** عصابة رأس صغيرة لكل فرد + رباط معصم.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a small mischievous goblin with bright green skin, oversized head and very long pointed ears sticking out horizontally, two short curved daggers, tattered rust-orange rags, hunched posture, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🎯 6. shadow — قناص الظل · F3 ranged_bow

- **الظل:** قامة نحيفة ثابتة يعلوها قوس قصير أفقي (crossbow) مرفوع لمستوى الكتف + عباءة قصيرة مثلثة تنزل من كتف واحد — «خط أفقي فوق مثلث».
- **النِّسب مقابل ريغ F3:** أطول من الريغ بـ 5% وأنحف بـ 15%، وقفة جامدة مستقيمة (سكونه جزء من ظلّه — لا انحناء).
- **اللوحة:** Main `#2A3B3A` (رمادي مخضرّ غامق جدًا — من لون الكارت) · Accent `#3A8A7A` (مخضرّ بحري عند القناع والعين) · Metal `#1E2426` (معدن مطفي أسود تقريبًا).
- **قطعة الظل:** القوس الأفقي (crossbow) — السلاح الأفقي الوحيد في اللعبة، يُقرأ كخط مستقيم يعبر الجسم.
- **السلاح:** crossbow قصير أسود بذراعين أفقيين + سهم واحد جاهز دائمًا.
- **الخامات:** معدن مطفي (بطلة) + قماش غامق ملتصق بالجسم (لا عباءة فضفاضة — هو الوحيد في F3/F4 بلا قماش متموّج).
- **لون الفريق:** شريط رفيع واحد على كتف العباءة فقط — أصغر مواضع لون الفريق (شخصية تخفّي؛ الإشارة تكفي).
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a tall motionless shadow sniper in near-black matte armor and a tight dark half-cloak over one shoulder, a short horizontal crossbow held at shoulder height, teal visor mask, very dark grey-green palette with one teal accent, rigid upright posture, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🪶 7. lancer — فارس العاصفة · F2 melee_agile (انظر ملحوظة العائلة في قسم 3)

- **الظل:** رمح طويل جدًا ممدود أفقيًا للأمام يعبر المشهد كله + خوذة بريشة عمودية عالية — «خط طويل وريشة».
- **النِّسب مقابل ريغ F2:** أطول أعضاء العائلة (+8%)، انحناء أمامي خفيف دائم كأنه على وشك اندفاع، ساقان طويلتان.
- **اللوحة:** Main `#D8A84A` (ذهبي رملي — لون الكارت) · Accent `#FFF3D6` (ريشة وقماش فاتح) · Metal `#C9A86A` (نحاس/برونز فاتح).
- **قطعة الظل:** الرمح — أطول سلاح في اللعبة (حوالي ضعف طول جسمه)، أفقي دائمًا في المشي والـ idle.
- **السلاح:** رمح اندفاع (lance) برأس عريض مسطّح + علم صغير مثلث تحت الرأس (مش لون فريق — بلون Accent).
- **الخامات:** معدن برونزي خفيف (بطلة) + ريش.
- **لون الفريق:** العلم المثلث تحت رأس الرمح يتحول للون الفريق — موضع متحرك يُرى أثناء الاندفاع.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a swift storm lancer in light bronze armor, an extremely long lance held horizontally forward, twice his body length, tall vertical feather plume on his helmet, small triangular pennant under the lance head, sandy gold and cream palette, leaning-forward ready posture, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### ➕ 8. mender — المداوي · F4 caster

- **الظل:** عباءة فاتحة بقمّة دائرية (هود/قناع مستدير، لا نقطة مدببة) + عصا قصيرة تعلوها حلقة — «قبة وحلقة».
- **النِّسب مقابل ريغ F4:** أقصر أعضاء العائلة بـ 5% وأعرض قليلًا عند الكتفين، وقفة مفتوحة (ذراعان بعيدتان عن الجسم شوية — لغة جسد «مُرحّبة»).
- **اللوحة:** Main `#E8E4D8` (أبيض عاجي — الوحيد بلون أساسي فاتح) · Accent `#6FE0A0` (أخضر شفاء متوهج — لون الكارت) · Cloth `#B9C9B0` (قماش أخضر باهت).
- **قطعة الظل:** الهود الدائري الكبير — الرأس الوحيد «الدائري» في اللعبة (الباقون: مدبب، مسطّح، أذنان، أو عارٍ).
- **قطعة الظل (تكملة):** حلقة العصا تُقرأ كدائرة صغيرة فوق يده.
- **السلاح:** عصا قصيرة بحلقة معدنية في أعلاها يتدلّى منها شريطا قماش.
- **الخامات:** قماش فاتح نظيف (بطلة) — الوحيد بلا معدن قتالي ولا درع.
- **لون الفريق:** الشريطان المتدليان من حلقة العصا.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a gentle healer in clean ivory-white robes with a large round hood, short staff topped with a metal ring and two hanging ribbons, soft glowing green accents, open welcoming posture, ivory and pale green palette, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🛡️ 9. bulwark — حارس الصخر · F1 melee_heavy

- **الظل:** جدار: درع برجي مستطيل أعرض من جسمه يخفي نصفه السفلي كله + كتف صخري واحد ضخم — «باب ماشي».
- **النِّسب مقابل ريغ F1:** أعرض أعضاء العائلة بعد العملاق (عرض ×1.35)، رأس صغير نسبيًا فوق الدرع، رجلان قصيرتان، scale الكارت 1.3.
- **اللوحة:** Main `#8A8A96` (رمادي حجري — لون الكارت) · Accent `#C96F2E` (نحاسي صدئ لحواف الدرع) · Metal `#5E6068` (حديد مطفي غامق).
- **قطعة الظل:** الدرع البرجي (tower shield) المستطيل — مختلف هندسيًا عن درع الفارس المدبب: ده مستطيل كامل بزوايا قائمة.
- **السلاح:** لا سلاح ظاهر — الدرع هو السلاح (bash وslam بالدرع حسب SKILLS). يده الحرة قبضة معزّزة فقط.
- **الخامات:** حجر/حديد مطفي خشن (بطلة) — ملمس صخري مكسّر الحواف، لا انعكاس.
- **لون الفريق:** شريط عمودي واحد في منتصف وجه الدرع.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a stocky rock guardian hiding behind a huge rectangular tower shield wider than his body, rough stone-grey matte armor with rusty copper edges, one massive rocky shoulder guard, no visible weapon, short legs, stone grey and rust palette, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 💣 10. bomber — المفجّر · F2 melee_agile

- **الظل:** جسم صغير مائل للأمام وفوق رأسه كرة سوداء ضخمة مرفوعة بيدين — «نقطة سوداء كبيرة فوق رأس صغير».
- **النِّسب مقابل ريغ F2:** أقصر أعضاء العائلة (−8%)، ميل أمامي واضح 20° دائم، ذراعان مرفوعتان في الـ idle (القنبلة جزء من ظلّه الثابت).
- **اللوحة:** Main `#E0643A` (برتقالي محروق — لون الكارت) · Accent `#2A2A2E` (أسود القنبلة والفيتيل) · Cloth `#7A3B22` (جلد/قماش غامق محروق الحواف).
- **قطعة الظل:** القنبلة الكروية فوق رأسه — أكبر «كرة» في اللعبة وقطرها ~40% من طول جسمه.
- **السلاح:** قنبلة حديدية كروية بفيتيل قصير يطلع منه شرارة برتقالية ثابتة (نقطة الضوء الوحيدة عليه).
- **الخامات:** قماش/جلد محروق (بطلة) + حديد أسود.
- **لون الفريق:** حزام الخصر العريض + لفّة رأس.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a short reckless bomber leaning forward, holding a huge round black iron bomb above his head with both hands, short sparking fuse, scorched burnt-orange clothes with darkened burnt edges, burnt orange and black palette, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### ❄️ 11. frost — ساحرة الصقيع · F4 caster

- **الظل:** تاج بلّوري بثلاث شعب حادة طالعة من الرأس + عباءة ضيقة تنتهي بحواف مثلثة كالزجاج المكسور — «تاج من الشظايا».
- **النِّسب مقابل ريغ F4:** أنحف أعضاء العائلة (−12% عرضًا)، وقفة مستقيمة حادة، ذراع واحدة مرفوعة دائمًا نصف رفع (يد الإلقاء).
- **اللوحة:** Main `#8FD8FF` (أزرق جليدي — لون الكارت) · Accent `#FFFFFF` (أبيض ثلجي للحواف والتاج) · Cloth `#4A7BA6` (أزرق غامق للعباءة).
- **قطعة الظل:** التاج البلّوري الثلاثي — «شُعب» مشرّفة تختلف كليًا عن قبعة الساحر المنحنية وعن هود المداوي الدائري.
- **السلاح:** عصا قصيرة تنتهي بشظية بلّور طويلة مدببة (كأنها قطعة جليد مكسورة).
- **الخامات:** بلّور/جليد (بطلة) + قماش غامق.
- **لون الفريق:** وشاح خصر رفيع + حافة واحدة من العباءة.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a slim sharp frost witch wearing a three-pronged ice crystal crown, narrow dark blue robe with jagged triangular hem like broken glass, short staff ending in one long sharp ice shard, ice blue and white palette, one hand half-raised, precise rigid posture, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🩸 12. reaper — صائد الدماء · F2 melee_agile

- **الظل:** منجل ضخم مقوّس فوق الكتف كنصف قمر + عباءة قصيرة ممزقة ترفرف خلفه — «هلال حديدي فوق كتف».
- **النِّسب مقابل ريغ F2:** الريغ القياسي بانحناء أمامي خفيف، ذراع السلاح أطول بصريًا بسبب المنجل، وقفة منخفضة (ركب مثنية شوية دائمًا).
- **اللوحة:** Main `#5A1020` (أحمر دموي غامق جدًا — من لون الكارت) · Accent `#B02A4A` (قرمزي عند الحواف والعينين) · Metal `#3A3F46` (حديد غامق لنصل المنجل).
- **قطعة الظل:** نصل المنجل المقوّس — أكبر قوس معدني في اللعبة، يختلف عن قوس الرماة الخشبي بالاتجاه (لتحت/للخلف) وبأنه فوق الكتف لا فوق الرأس.
- **السلاح:** منجل حرب (war scythe) بمقبض طويل ونصل مقوّس عريض.
- **الخامات:** قماش غامق ممزق (بطلة) + حديد غامق.
- **لون الفريق:** قطعة قماش واحدة مربوطة على ذراعه الحرة — ترفرف مع حركته.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral standing pose, plain light grey background, a low-crouched blood reaper in dark torn crimson cloth, a huge curved war scythe blade arching over his shoulder like a crescent, dark iron blade, deep dark red and crimson palette, hunched predatory posture, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

### 🦅 13. thunderbird — طائر الرعد · F5 flyer

- **الظل:** جناحان مفرودان بعرض يعادل ضعف طول جسمه + ذيل ريش متشعّب — الوحيد اللي ظلّه «أفقي» بالكامل ويطير فوق مستوى الأرض.
- **النِّسب مقابل ريغ F5:** هو مرجع العائلة: جسم صغير انسيابي (~35% من عرض الظل كله)، رقبة قصيرة، منقار مدبب.
- **اللوحة:** Main `#6FB8FF` (أزرق سماوي — لون الكارت) · Accent `#FFE14A` (أصفر كهربائي عند أطراف الريش والمنقار) · Cloth/Feather `#3E6FA8` (ريش أغمق للظهر والذيل).
- **قطعة الظل:** مدى الجناحين (wingspan) — أي طائر مستقبلي لازم يختلف عنه في شكل الجناح أو الذيل، لا في الحجم فقط.
- **السلاح:** لا سلاح — منقار ومخالب + الصاعقة من جسمه (chain حسب SKILLS).
- **الخامات:** ريش (بطلة) بطبقتين: ريش ظهر غامق خشن + ريش بطن أفتح.
- **لون الفريق:** شريط ريش بلون الفريق على حافة الجناح الأمامي (leading edge) — يُقرأ وهو بيخفق.
- **Concept prompt:**
```
Stylized realism game character concept art, front view and side view side by side, neutral flying pose with wings fully spread, plain light grey background, a majestic thunder bird with a huge wingspan twice its body length, small streamlined body, sharp beak, forked tail feathers, sky blue feathers with electric yellow tips on wings and beak, darker blue back feathers, chunky readable proportions, clean surfaces, no small details, mobile game character design, not cartoonish, not blocky
```

---

## 3) مصفوفة الاتساق — Consistency Matrix

القاعدة: **العائلة تتشارك «قواعد جسم»، والشخصية تملك «قطعة ظل» لا يشاركها فيها حد — حتى جوه عائلتها.**

| العائلة | القواعد البصرية المشتركة (Visual Grammar) | قطع الظل الموزعة (ممنوع التكرار) |
|---|---|---|
| **F1 melee_heavy** | عريض ومنخفض: عرض كتف ≥ 55% من الطول، مركز ثقل واطي، وقفة ثابتة بساقين متباعدتين، معدن/حجر هو الخامة البطلة، حركة بصرية «ثقيلة» حتى في الرسم الثابت | knight = درع مدبب طويل · bulwark = درع برجي مستطيل · giant = قبضة وكتفان بلا درع أصلًا |
| **F2 melee_agile** | نحيف وعالٍ نسبيًا أو منحنٍ للأمام: جسم مائل، أطراف طويلة بصريًا، سلاح مرفوع/ممدود دائمًا في الـ idle، خامات خفيفة (جلد/قماش/ريش) | goblins = أذنان أفقيتان · reaper = منجل فوق الكتف · bomber = قنبلة فوق الرأس · lancer = رمح أفقي + ريشة عمودية |
| **F3 ranged_bow** | قامة مستقيمة هادئة، السلاح هو أعلى/أعرض نقطة في الظل، الجسم أفتح بناءً من F1 (لا دروع ضخمة)، اليدان مشغولتان بالسلاح دائمًا | archers = قوس طويل فوق الرأس · shadow = قوس أفقي على الكتف |
| **F4 caster** | عمودي بالكامل: الشكل مثلث/عمود قماشي، الرأس «قمة معمارية»، لا معدن قتالي ظاهر، العصا امتداد عمودي للجسم | wizard = قبعة مدببة منحنية · frost = تاج بلّوري ثلاثي · mender = هود دائري + حلقة |
| **F5 flyer** | أفقي بالكامل: العرض > الطول، الظل فوق الأرض (blob shadow تحته جزء من هويته)، ريش فقط | thunderbird = جناحان مفرودان + ذيل متشعّب (مرجع أي طائر جاي) |

**قواعد عبر العائلات:**
- شكل «قمة الرأس» وحده يفرّق 10 من الـ 13: مسطّحة (knight) · هلال خشب (archers) · عارية بين كتفين (giant) · مدببة منحنية (wizard) · أذنان (goblins) · قناع (shadow) · ريشة عمودية (lancer) · دائرة (mender) · مخفية فوق درع (bulwark) · فيتيل وقنبلة (bomber) · تاج شظايا (frost) · منجل (reaper) · منقار وجناح (thunderbird).
- لا شخصيتين بنفس درجة «عرض الظل»: الترتيب من الأعرض للأضيق — giant > bulwark > knight > reaper > archers > lancer > bomber > wizard > mender > frost > shadow > goblins (والطائر برّه المقارنة لأنه أفقي).
- لون الهوية المشبّع لا يتكرر بنفس الدرجة: الأزرق للفارس فولاذي غامق، للصقيع جليدي فاتح، للطائر سماوي — ثلاثتهم «أزرق» ومستحيل يتلخبطوا بالقيمة (dark / light / mid).

*ملحوظة عائلة الـ lancer: وثيقة المهارات وزّعت 12 وحدة وسابته؛ اتحط هنا في F2 لأنه اندفاعي سريع (speed 2.5 + charge) بقواعد جسم agile، مع سلاحه الطولي المميز — لو فريق المعارك قرر F1 لاحقًا، بطاقته البصرية تشتغل في العائلتين من غير تغيير القطعة ولا اللوحة.*

---

## 4) ترتيب الإنتاج — Production Order

**أول 3 شخصيات تترسم كمفهوم (Style Anchors):**

1. **knight — الفارس:** مرجع العائلة الأثقل والأكثر ظهورًا في أي ماتش، وهو «المعيار» اللي قياسات النِّسب والقيم بتتظبط عليه. لو أسلوبه نجح، نص اللعبة اتظبط. وكمان هو صاحب أسوأ نسخة حالية (الوجه الموحّل) — إصلاحه أولًا يثبت إن الاتجاه الجديد شغال.
2. **giant — العملاق:** الطرف الأقصى للحجم والظل (160px). بيختبر القاعدة الأصعب: قطعة ظل ضخمة نظيفة بلا بروزات عشوائية، ولون فريق يُقرأ على أكبر جسم. لو العملاق اتقرا صح من آخر الميدان، أي شخصية أصغر هتتقرا.
3. **frost — ساحرة الصقيع:** الطرف الأقصى المعاكس: أنحف جسم + خامة غير معدنية (بلّور) + عنصر بصري (جليد) لازم يفضل «هوية» مش طبقة fx. بتثبت إن العائلات الخفيفة والسحرة ليهم نفس قوة قراءة الثقال، وإن أسلوب الـ stylized realism شغال على القماش والبلّور مش على الدروع بس.

التلاتة مع بعض بيغطوا: معدن/قماش/بلّور — تقيل/خفيف — ذكر/أنثى — أرضي/عنصري. بعدهم أي شخصية من العشرة الباقيين «تُقاس» عليهم قبل ما تترسم.

**اختبار القبول لكل رسم مفهوم (قبل ما يروح للـ modelling):**
1. **اختبار الظل الصافي:** الرسم يتحول لأسود كامل ويتعرض بجانب ظلال الـ 12 الباقيين على 3 أشخاص ما شافوش التصميمات — لازم يتعرف بنسبة 100% وبلا تردد.
2. **اختبار حجم الموبايل:** الرسم يتصغّر لـ 120px طولًا (و160 للعملاق) على خلفية لقطة ميدان حقيقية — لازم يتقرا: قطعة الظل + لون الهوية + اتجاه السلاح، في أقل من ثانيتين.
3. **اختبار الفريقين:** نفس الرسم بنسختين (شريط أزرق/أحمر) — لازم الفرق يتلاحظ فورًا والشخصية تفضل «نفس الشخصية» في النسختين.
4. **اختبار الثانيتين:** لقطة فيها الشخصية وسط 6 وحدات تانية من الميدان الفعلي — لو العين ما راحتش ليها أو اتلخبطت مع جار، يرجع التصميم.

أي رسم يفشل في أي اختبار يرجع للتصميم بعيب مسمّى (ظل ملخبط / قيمة ذائبة / لون فريق طاغي) — مفيش «قريب كفاية» ومفيش دمج جزئي.
