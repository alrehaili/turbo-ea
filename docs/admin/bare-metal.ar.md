# خادم Linux (بدون Docker)

لا يحتاج Turbo EA إلى Docker. الخادم الخلفي تطبيق Python، والواجهة الأمامية مجموعة من الملفات الثابتة، وكلاهما يعمل مباشرة على خادم Linux بجوار PostgreSQL وnginx. تثبّت هذه الصفحة هذه المكوّنات على خادم واحد خطوة بخطوة، مع systemd للحفاظ على تشغيل الخادم الخلفي.

اختر هذا المسار عندما لا يُسمح بالحاويات على الخادم أو لا يُرغب بها. وحيثما يتوفر Docker، فإن [Docker Compose](../getting-started/setup.md) أسرع في التثبيت والترقية، لأن الصور تصل مبنيةً ومفحوصةً مسبقًا.

ملفات الإعداد الثلاثة التي تستخدمها هذه الصفحة موجودة في [`deploy/bare-metal/`](https://github.com/<your-account>/turbo-ea/tree/main/deploy/bare-metal) ضمن المستودع، وهي جاهزة للنسخ:

| الملف | يُثبَّت باسم | الغرض |
|---|---|---|
| `turbo-ea.env.example` | `/etc/turbo-ea/turbo-ea.env` | إعدادات الخادم الخلفي |
| `turbo-ea-backend.service` | `/etc/systemd/system/turbo-ea-backend.service` | يشغّل الخادم الخلفي كخدمة |
| `nginx-turbo-ea.conf` | `/etc/nginx/sites-available/turbo-ea` | HTTPS ورؤوس الأمان والتطبيق ومحرر المخططات |

## كيف تترابط المكوّنات

```mermaid
flowchart LR
    U[Browser] -->|HTTPS 443| N[nginx]
    N -->|/api/| B[Backend — uvicorn<br/>127.0.0.1:8000, one process]
    N -->|/drawio/| D["Diagram editor files<br/>/var/www/turbo-ea/drawio"]
    N -->|everything else| H["The built app<br/>/var/www/turbo-ea/html"]
    B --> P[(PostgreSQL<br/>localhost:5432)]
    B --> F[(backend/data<br/>uploads and extensions)]
```

nginx وحده يمكن الوصول إليه من الشبكة. يستمع الخادم الخلفي على `127.0.0.1`، ويستمع PostgreSQL على `localhost`.

**هذا تثبيت إنتاجي، وليس إعداد التطوير.** إعداد التطوير في [CONTRIBUTING](https://github.com/<your-account>/turbo-ea/blob/main/CONTRIBUTING.md) يشغّل `uvicorn --reload` وخادم التطوير Vite (`npm run dev`)، وهما يقدّمان الشيفرة المصدرية غير المبنية ومخصصان لشخص واحد يحرّر الشيفرة. أما هنا فتُبنى الواجهة الأمامية مرة واحدة إلى ملفات ثابتة يقدّمها nginx، ويعمل الخادم الخلفي كخدمة دون `--reload`، ويضيف nginx بروتوكول HTTPS ورؤوس الأمان ومحرر المخططات.

## المتطلبات

| المكوّن | الإصدار | ملاحظات |
|---|---|---|
| Linux | ‏Ubuntu 24.04 LTS أو Debian 12 | تستخدم الأوامر أدناه `apt`. تعمل أنظمة عائلة RHEL بالطريقة نفسها باستخدام `dnf` وأسماء الحزم الخاصة بها. |
| المعالج والذاكرة والقرص | ‏2 vCPU و4 غيغابايت RAM و20 غيغابايت قرص | يكفي للبدء. بناء الواجهة الأمامية وحده يحتاج نحو 4 غيغابايت من الذاكرة. |
| PostgreSQL | 18 | الإصدار الذي يختبره المشروع ويشحنه. |
| Python | 3.11 أو أحدث | يُوصى بـ 3.12 (الافتراضي في Ubuntu 24.04). |
| Node.js | ‏24 مع npm 11 | لـ **بناء** الواجهة الأمامية فقط؛ راجع [البناء على جهاز آخر](#building-on-another-machine). |
| nginx | 1.22 أو أحدث | تكفي حزمة التوزيعة نفسها. |
| git | أي إصدار | لجلب الشيفرة ومحرر DrawIO. |
| شهادة TLS | — | من جهة إصدار الشهادات في مؤسستك، أو Let's Encrypt إذا كان الخادم متاحًا من الإنترنت. |

يُنفَّذ كل أمر في هذه الصفحة بواسطة مستخدم لديه `sudo`.

## 1. تثبيت حزم النظام

```bash
sudo apt update
sudo apt install -y git nginx python3 python3-venv python3-dev build-essential \
    curl ca-certificates rsync

# PostgreSQL 18, from the PostgreSQL project's own repository
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18

# Node.js 24 (only needed to build the frontend)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version   # v24.x
npm --version    # 11.x
```

في Debian 12 يكون Python الخاص بالنظام 3.11، وهو مدعوم.

## 2. إنشاء حساب الخدمة وجلب الشيفرة

يعمل الخادم الخلفي بحساب خاص غير ذي صلاحيات هو `turboea`، يملك الشيفرة ولا يملك شيئًا غيرها.

```bash
if id turboea >/dev/null 2>&1; then
    sudo usermod --home /opt/turbo-ea turboea
else
    sudo useradd --system --home-dir /opt/turbo-ea --shell /usr/sbin/nologin turboea
fi
sudo install -d -m 755 -o turboea -g turboea /opt/turbo-ea

sudo -u turboea -H git clone https://github.com/<your-account>/turbo-ea.git /opt/turbo-ea/src
```

تعمل هذه الأوامر أيضًا إذا كان الحساب `turboea` موجودًا من قبل، من محاولة سابقة مثلًا: فهي تنقل مجلده الرئيسي إلى `/opt/turbo-ea`، ويجعل `install -d` ذلك المجلد مملوكًا لـ `turboea` حتى لو أنشأه root أولًا. كل أمر في هذه الصفحة يعمل باسم `turboea` يستخدم `-H`، كي تحفظ git وpip وnpm ذاكرتها المؤقتة في ذلك المجلد الرئيسي.

لتثبيت إصدار محدد بدلًا من أحدث شيفرة، اسحب وسمه (tag):

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H git checkout vX.Y.Z
```

تفترض بقية هذه الصفحة أن الشيفرة في `/opt/turbo-ea/src`. إذا اخترت موقعًا آخر، فغيّر المسارات في `turbo-ea-backend.service` بما يلائمه.

!!! tip "لا يوجد اتصال بالإنترنت على الخادم"
    استنسخ المستودع على جهاز لديه اتصال، وانسخ المجلد إلى `/opt/turbo-ea/src`، ثم شغّل `sudo chown -R turboea:turboea /opt/turbo-ea/src`. تنزّل الخطوتان 4 و6 حزمًا أيضًا؛ راجع [البناء على جهاز آخر](#building-on-another-machine).

## 3. إنشاء قاعدة البيانات

```bash
sudo -u postgres psql <<'SQL'
CREATE USER turboea WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE turboea OWNER turboea;
\c turboea
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SQL
```

لا تنشئ أي جداول: يُنشئ الخادم الخلفي المخطط بالكامل عند أول تشغيل. تستخدم بعض ترقيات المخطط الامتداد `pgcrypto`. وإنشاؤه هنا بصفة المستخدم الأعلى صلاحية في PostgreSQL يعني أن تلك الترقيات لا تعتمد أبدًا على صلاحيات حساب التطبيق.

يقبل الإعداد الافتراضي لـ PostgreSQL على Ubuntu وDebian اتصالات كلمة المرور من `localhost`، وهو ما يستخدمه الخادم الخلفي.

## 4. تثبيت الخادم الخلفي

```bash
cd /opt/turbo-ea/src/backend
sudo -u turboea -H python3 -m venv .venv
sudo -u turboea -H .venv/bin/pip install --upgrade pip
sudo -u turboea -H .venv/bin/pip install .
sudo -u turboea -H mkdir -p data
```

يحتوي المجلد `data` على المرفقات والإضافات المثبَّتة وحزم نقل مساحة العمل. وهو المجلد الوحيد الذي يكتب فيه الخادم الخلفي، ويجب أخذ نسخة احتياطية منه مع قاعدة البيانات.

## 5. إعداد الخادم الخلفي وتشغيله

ثبّت ملف الإعدادات بحيث يقرأه root ومجموعة `turboea` فقط:

```bash
sudo install -d -m 750 -o root -g turboea /etc/turbo-ea
sudo install -m 640 -o root -g turboea \
    /opt/turbo-ea/src/deploy/bare-metal/turbo-ea.env.example /etc/turbo-ea/turbo-ea.env

# Generate the secret key
python3 -c "import secrets; print(secrets.token_urlsafe(64))"

sudo nano /etc/turbo-ea/turbo-ea.env
```

اضبط هذه القيم على الأقل:

| الإعداد | القيمة |
|---|---|
| `SECRET_KEY` | القيمة التي أُنشئت للتو. يرفض الخادم الخلفي العمل ما دامت القيمة النائبة موجودة. |
| `ALLOWED_ORIGINS` | العنوان الذي يكتبه المستخدمون في المتصفح، مثل `https://ea.example.org`. بدون شرطة مائلة في النهاية. |
| `POSTGRES_PASSWORD` | كلمة المرور المختارة في الخطوة 3. |
| `TURBO_EA_BOOTSTRAP_ADMIN_EMAIL` | عنوان البريد الإلكتروني للمسؤول الأول. |
| `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` | كلمة مروره الأولى: 10 أحرف على الأقل، مع حرف كبير ورقم. |

!!! warning "احتفظ بنسخة من `SECRET_KEY` مع نسخك الاحتياطية"
    يشفّر المفتاح الأسرار المخزّنة مثل أسرار عميل SSO وكلمات مرور SMTP. لا تستطيع قاعدة بيانات مستعادة على خادم بمفتاح مختلف قراءتها.

!!! danger "القيمة `RESET_DB=true` تحذف جميع البيانات"
    اترك `RESET_DB` وجميع إعدادات `SEED_*` على `false`. مع `RESET_DB=true` يحذف التشغيل التالي كل جدول.

ثم ثبّت الخدمة وشغّلها:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/turbo-ea-backend.service \
    /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now turbo-ea-backend

sudo journalctl -u turbo-ea-backend -f        # Ctrl+C to stop following
curl -s http://127.0.0.1:8000/api/health      # {"status":"ok","version":"..."}
```

ينشئ التشغيل الأول المخطط، وهو يستغرق بعض الوقت. عندما يستجيب `/api/health` يكون الخادم الخلفي جاهزًا.

!!! note "عملية خلفية واحدة بالضبط"
    لا تضف `--workers` ولا تشغّل نسخة ثانية. يعيش تدفق التحديثات المباشرة ومحدِّد معدل تسجيل الدخول وذاكرة الصلاحيات المؤقتة في ذاكرة العملية، وتعمل المهام المجدولة (تنظيف الاحتفاظ ولقطات KPI والمهام المتكررة) داخلها. ستؤدي عملية ثانية إلى تقسيم الثلاثة الأولى وتشغيل كل مهمة مرتين.

## 6. بناء الواجهة الأمامية وتثبيت محرر المخططات

```bash
cd /opt/turbo-ea/src/frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build

sudo install -d -m 755 /var/www/turbo-ea
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
```

محرر المخططات هو DrawIO، ويُقدَّم من الخادم نفسه. ينزّل `scripts/e2e/install-drawio.sh` الإصدار نفسه الذي تستخدمه صورة Docker ويطبّق عليه التعديلات نفسها. شغّله بصفة `turboea`، ثم انسخ الناتج إلى مكانه:

```bash
cd /opt/turbo-ea/src
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

## 7. إعداد nginx وHTTPS

ضع الشهادة (مع سلسلتها الوسيطة) والمفتاح الخاص:

```bash
sudo install -d -m 755 /etc/ssl/turbo-ea
sudo install -m 644 fullchain.pem /etc/ssl/turbo-ea/fullchain.pem
sudo install -m 600 privkey.pem   /etc/ssl/turbo-ea/privkey.pem
```

ثبّت الموقع مع استبدال `ea.example.org` باسم الخادم:

```bash
sudo install -m 644 /opt/turbo-ea/src/deploy/bare-metal/nginx-turbo-ea.conf \
    /etc/nginx/sites-available/turbo-ea
sudo sed -i 's/ea\.example\.org/ea.your-company.org/g' /etc/nginx/sites-available/turbo-ea
sudo ln -s /etc/nginx/sites-available/turbo-ea /etc/nginx/sites-enabled/turbo-ea
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

يعيد ملف الموقع إنتاج ما تقدّمه صور Docker: رؤوس الأمان نفسها وسياسة Content-Security-Policy نفسها، وحد الرفع البالغ 21 ميغابايت (2 غيغابايت لاستيراد مساحات العمل)، والإعدادات التي تُبقي تدفق التحديثات المباشرة مفتوحًا، وقواعد التخزين المؤقت للتطبيق والمحرر. وتشرح التعليقات في الملف كل جزء.

!!! warning "تحرير موقع nginx"
    في nginx، يستبدل `add_header` داخل `location` كل الرؤوس الموروثة من كتلة server. لهذا يكرّر كل location في الملف المجموعة الكاملة من رؤوس الأمان. ويجب أن يفعل أي location تضيفه الشيء نفسه، وإلا خرجت استجاباته بلا أي رؤوس أمان.

إذا كان موازن أحمال أو وكيل عكسي آخر أمام هذا الخادم، فأزل التعليق عن أسطر `set_real_ip_from` في ملف الموقع واضبط عنوان الوكيل. وإلا فسيرى سجل التدقيق ومحدِّد معدل تسجيل الدخول عنوان الوكيل لكل مستخدم.

اسمح في جدار الحماية بحركة الويب وSSH فقط:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 8. تسجيل الدخول الأول

1. افتح `https://ea.your-company.org` وسجّل الدخول بحساب المسؤول التمهيدي.
2. غيّر كلمة مرورك: افتح **الإدارة ← المستخدمون والأدوار**، وانقر أيقونة التعديل في صفّك، وأدخل كلمة مرور جديدة في حقل **كلمة المرور**.
3. احذف السطر `TURBO_EA_BOOTSTRAP_ADMIN_PASSWORD` من `/etc/turbo-ea/turbo-ea.env`، ثم شغّل `sudo systemctl restart turbo-ea-backend`. لا يعمل التمهيد إلا ما دام لا يوجد مسؤول، لكن يجب ألا تبقى كلمة المرور على القرص.
4. أنشئ بقية الحسابات ضمن **الإدارة ← المستخدمون والأدوار** (راجع [المستخدمون والأدوار](users.md))، أو اربط الدخول الموحّد (راجع [المصادقة والدخول الموحّد](sso.md)).
5. لإرسال رسائل الإشعارات وروابط إعادة تعيين كلمة المرور، اضبط البريد الإلكتروني ضمن **الإدارة ← الإعدادات** (راجع [الإعدادات العامة](settings.md#email)).

## 9. فحص التثبيت

| الفحص | ما يثبته |
|---|---|
| أنشئ بطاقة، وأعد تحميل الصفحة، ثم افتح البطاقة مرة أخرى. | يعمل الخادم الخلفي وقاعدة البيانات. |
| افتح البطاقة في تبويبين للمتصفح، وغيّرها في أحدهما، وراقب تحديث الآخر. | يمر تدفق التحديثات المباشرة عبر nginx. |
| أنشئ مخططًا، وأضف شكلًا واحفظ. | يُقدَّم محرر المخططات بشكل صحيح. |
| ارفع مرفقًا إلى بطاقة، ثم نزّله. | المجلد `data` قابل للكتابة. |
| شغّل `curl -sI https://ea.your-company.org/` وابحث عن `content-security-policy` في الناتج. | تُرسَل رؤوس الأمان. |

## الخوادم بدون اتصال بالإنترنت { #offline }

يعمل Turbo EA دون أي اتصال صادر. تحاول بعض الميزات الاختيارية الوصول إلى الإنترنت، وكل منها إما معطّل أو يكتفي بالإبلاغ بأنه غير متصل:

- **إشعارات التحديث** تتحقق يوميًا من وجود إصدار أحدث. عطّلها من [الإدارة ← الإعدادات ← إشعارات التحديث](settings.md#update-notifications).
- **تبويب متجر الإضافات** يعرض تلميحًا بدلًا من الفهرس. تُثبَّت الإضافات من ملفات؛ راجع [متجر الإضافات](extensions.md).
- **اقتراحات الوصف بالذكاء الاصطناعي** تحتاج إلى نقطة نهاية لنموذج داخل شبكتك؛ وإلا فأبقِ `AI_AUTO_CONFIGURE=false`. راجع [قدرات الذكاء الاصطناعي](ai.md).

الخطوط والأيقونات ورمز الريال السعودي ومرجع واجهة البرمجة جزء من التثبيت، لذلك لا يحتاج المتصفح أيضًا إلى اتصال بالإنترنت.

### البناء على جهاز آخر { #building-on-another-machine }

ينزّل التثبيت حزم Python (الخطوة 4) وحزم npm وDrawIO (الخطوة 6). عندما لا يستطيع الخادم الوصول إلى هذه المصادر، نفّذ التنزيلات على جهاز Linux متصل بالإنترنت له إصدار التوزيعة نفسه وبنية المعالج نفسها، ثم انسخ النتائج:

- **الخادم الخلفي:** نفّذ الخطوة 4 على الجهاز المتصل في المسار نفسه (`/opt/turbo-ea/src/backend`)، ثم انسخ `.venv`. لا تعمل البيئة الافتراضية إلا في المسار الذي أُنشئت فيه.
- **الواجهة الأمامية:** شغّل `npm ci` و`npm run build`، ثم انسخ `frontend/dist/` إلى `/var/www/turbo-ea/html/` على الخادم. عندها لا يحتاج الخادم إلى Node.js.
- **محرر المخططات:** شغّل `install-drawio.sh` وانسخ المجلد الناتج إلى `/var/www/turbo-ea/drawio/`.

## النسخ الاحتياطي

خذ نسخة احتياطية من أمرين، واحتفظ بـ `SECRET_KEY` معهما:

1. **قاعدة البيانات.**
2. **المجلد `data`** ‏(`/opt/turbo-ea/src/backend/data`): المرفقات والإضافات المثبَّتة وحزم النقل غير الموجودة في قاعدة البيانات.

مهمة ليلية تحتفظ بـ 14 يومًا:

```bash
sudo install -d -m 700 -o postgres /var/backups/turbo-ea
sudo tee /etc/cron.d/turbo-ea-backup >/dev/null <<'CRON'
30 2 * * * postgres pg_dump -Fc turboea > /var/backups/turbo-ea/db-$(date +\%F).dump
40 2 * * * root tar -czf /var/backups/turbo-ea/data-$(date +\%F).tar.gz -C /opt/turbo-ea/src/backend data
50 2 * * * root find /var/backups/turbo-ea -type f -mtime +14 -delete
CRON
```

انسخ النسخ الاحتياطية أيضًا إلى جهاز آخر؛ فالنسخة الموجودة على القرص نفسه لا تنجو من فقدان القرص.

اختبر الاستعادة قبل دخول البيانات الحقيقية، ثم بشكل دوري بعد ذلك:

```bash
sudo -u postgres createdb turboea_restore_test
sudo -u postgres pg_restore -d turboea_restore_test /var/backups/turbo-ea/db-YYYY-MM-DD.dump
sudo -u postgres psql -d turboea_restore_test -c 'SELECT count(*) FROM cards;'
sudo -u postgres dropdb turboea_restore_test
```

للاستعادة الفعلية: أوقف الخادم الخلفي، واحذف قاعدة البيانات `turboea` وأعد إنشاءها كما في الخطوة 3، واستعد الملف المفرَّغ إليها بالأمر `pg_restore -d turboea`، وفك أرشيف `data` إلى `/opt/turbo-ea/src/backend/`، ثم شغّل الخادم الخلفي. المزيد عن التعافي في [العمليات والترقيات](operations.md#rollback-and-recovery).

## الترقية

اقرأ أولًا سجل التغييرات لكل إصدار بين الإصدار المثبَّت والإصدار المستهدف. ثم:

```bash
# 1. Back up
sudo -u postgres pg_dump -Fc turboea > /var/backups/turbo-ea/before-upgrade.dump
sudo tar -czf /var/backups/turbo-ea/data-before-upgrade.tar.gz -C /opt/turbo-ea/src/backend data

# 2. Fetch the new version
cd /opt/turbo-ea/src
sudo -u turboea -H git fetch --tags
sudo -u turboea -H git checkout vX.Y.Z

# 3. Backend: install, restart, watch the schema upgrade
cd backend
sudo -u turboea -H .venv/bin/pip install .
sudo systemctl restart turbo-ea-backend
sudo journalctl -u turbo-ea-backend -f

# 4. Frontend and editor: rebuild and copy
cd ../frontend
sudo -u turboea -H npm ci
sudo -u turboea -H NODE_OPTIONS=--max-old-space-size=4096 npm run build
sudo rsync -a --delete dist/ /var/www/turbo-ea/html/
cd ..
sudo -u turboea -H bash scripts/e2e/install-drawio.sh /opt/turbo-ea/drawio-build
sudo rsync -a --delete /opt/turbo-ea/drawio-build/ /var/www/turbo-ea/drawio/
```

يطبّق الخادم الخلفي ترقيات المخطط عند بدء التشغيل، قبل أن يخدم الطلبات؛ راجع [كيف تعمل الترقيات](operations.md#how-upgrades-work-alembic-migrations).

!!! warning "تراجع بالنسخة الاحتياطية، لا بشيفرة أقدم"
    يجب ألا تعمل الشيفرة الأقدم أبدًا على قاعدة بيانات رقّتها شيفرة أحدث. للعودة، استعد `before-upgrade.dump` وأرشيف البيانات، ثم اسحب الوسم السابق وكرر الخطوتين 3 و4.

## استكشاف الأخطاء وإصلاحها

| العَرَض | أين تنظر |
|---|---|
| لا يبدأ الخادم الخلفي | `sudo journalctl -u turbo-ea-backend -n 100`. تسمّي الأسطر الأخيرة المشكلة: غالبًا كلمة مرور قاعدة البيانات أو القيمة النائبة لـ `SECRET_KEY` أو قواعد كلمة المرور التمهيدية. |
| `502 Bad Gateway` | الخادم الخلفي لا يعمل: `systemctl status turbo-ea-backend`. |
| يعيدك تسجيل الدخول إلى صفحة تسجيل الدخول | يجب أن يطابق `ALLOWED_ORIGINS` عنوان المتصفح تمامًا، بما في ذلك `https://` وأي منفذ. |
| يبقى محرر المخططات فارغًا | الملف `/var/www/turbo-ea/drawio/index.html` مفقود: كرر جزء DrawIO من الخطوة 6. |
| تظهر تغييرات المستخدمين الآخرين بعد إعادة التحميل فقط | يجب أن يحتفظ الموقع `/api/` بالإعداد `proxy_buffering off`. |
| يفشل الرفع بالخطأ `413` | الملف أكبر من حد المرفقات البالغ 20 ميغابايت. |
| يرفض `npm ci` ملف القفل | إصدار npm أقدم من 11. ثبّت Node.js 24 الذي يأتي مع npm 11. |
| يتوقف بناء الواجهة الأمامية بخطأ نفاد الذاكرة | أبقِ `NODE_OPTIONS=--max-old-space-size=4096` وتأكد من أن الجهاز لديه 4 غيغابايت من الذاكرة الحرة. |

## ما لا تغطيه هذه الصفحة

- **خادم MCP**، الذي يتيح لمساعدي الذكاء الاصطناعي العمل مع بيانات Turbo EA، خدمة منفصلة في `mcp-server/`. وهو اختياري؛ راجع [تكامل MCP](mcp.md).
- **نشر المخططات على مواقع ويب أخرى** يحتاج إلى مواقع (locations) إضافية في nginx (`/embed/` و`/drawio-embed/`) بقواعد تضمين خاصة بها. ويقصر ملف الموقع التضمين على الخادم نفسه.
- **عدة خوادم أو التوافر العالي.** يعمل الخادم الخلفي بعملية واحدة بحكم التصميم؛ وللتكرار اعتمد على النسخ المتماثل في PostgreSQL ونسخ احتياطية قابلة للاستعادة بدلًا من مزيد من نسخ الخادم الخلفي.
