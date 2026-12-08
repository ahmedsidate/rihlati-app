# وكيل واتساب للمدير (قراءة فقط)

الدالة `rh-agent` (Supabase Edge Function) تستقبل رسائل واتساب من أرقام المدير المسجّلة فقط، وتجيب اعتماداً على «لقطة» الأرصدة التي يكتبها التطبيق عند فتحه عند المدير (المجموعة `agent_snap`، مقروءة للمدير فقط).

## الأسرار المطلوبة (Supabase → Edge Functions → Secrets)
| الاسم | المعنى |
|---|---|
| `ANTHROPIC_API_KEY` | مفتاح Anthropic API |
| `WA_TOKEN` | رمز الوصول الدائم من Meta (System User) |
| `WA_PHONE_ID` | معرّف رقم الهاتف في WhatsApp Cloud API |
| `WA_VERIFY_TOKEN` | كلمة تختارها أنت للتحقق من الـ webhook |
| `WA_APP_SECRET` | App Secret من تطبيق Meta (للتحقق من التوقيع) |
| `ADMIN_PHONES` | أرقام المدير بالصيغة الدولية بلا + وفصلها بفاصلة، مثل `22236000000,22237000000` |

## الربط في Meta
1. developers.facebook.com → إنشاء تطبيق Business → إضافة منتج WhatsApp.
2. تسجيل رقم الوكالة (لا يعمل مع رقم عليه تطبيق واتساب عادي).
3. Webhooks → Callback URL: `https://aoflodcxgswazbbryyqt.supabase.co/functions/v1/rh-agent` و Verify token = `WA_VERIFY_TOKEN` → اشتراك في حقل `messages`.
4. أرسل رسالة من رقم المدير إلى رقم الوكالة.
