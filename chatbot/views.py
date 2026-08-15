import re

from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

SUPPORTED_LANGS = ('en', 'ta', 'hi', 'te')

# ── English rule base (source of truth) ──────────────────────────────────────
CHATBOT_RULES = {
    'book':      "To book a mechanic, go to your Customer Dashboard and click 'Book a Mechanic'. Fill in your vehicle type, describe the issue, and select urgency. Our system will find the nearest mechanic for you!",
    'mechanic':  "Our mechanics are verified professionals. Once you book, the nearest available mechanic will be assigned to you automatically.",
    'track':     "You can track your booking status in real-time on your Customer Dashboard. Status updates from Pending to Accepted to En Route to Arrived to Completed.",
    'payment':   "Payment is simulated in this platform. You will see a service charge after the job is completed. We support UPI, Card, and Cash on Service.",
    'cancel':    "To cancel a booking, open the booking detail and click Cancel. You can cancel before the mechanic arrives.",
    'reschedule':"To reschedule a booking, open the booking detail and click Reschedule. Choose a new date and time, then confirm. You can reschedule before the mechanic arrives.",
    'review':    "After your service is completed, you can leave a rating (1-5 stars) and a comment for your mechanic.",
    'register':  "Click Register on the homepage. Choose your role (Customer or Mechanic) and fill in your details.",
    'login':     "Click Login on the homepage. Enter your username and password. Forgot password? Contact support.",
    'price':     "Service charges vary by job type. Typical charges: Basic checkup Rs.200-500, Tire change Rs.300-800, Battery jump Rs.300-600, Engine repair Rs.1000+.",
    'tyre':      "For tyre or tire issues, book a mechanic with urgency Emergency if you are stranded. Mention flat tyre in the issue description.",
    'tire':      "For tyre or tire issues, book a mechanic with urgency Emergency if you are stranded. Mention flat tyre in the issue description.",
    'battery':   "For dead battery, select Emergency urgency. Our mechanic can jump-start or replace your battery on-site.",
    'fuel':      "Running out of fuel? Some mechanics offer fuel delivery. Mention it in your issue description.",
    'tow':       "Need towing? Go to Tow Request from your dashboard. Enter your location and vehicle details. A tow truck will be dispatched.",
    'location':  "To share your live location, open your booking details and click Share Location. This helps the mechanic find you quickly.",
    'emergency': "For emergencies, tap the red SOS button on the homepage for instant assistance. You can also book with Emergency urgency from your dashboard.",
    'navigate':  "Use the sidebar menu to navigate. Dashboard shows overview, Bookings shows your service history, Profile shows your account details.",
    'faq':       "Common FAQs: How to book? Go to Dashboard and click Book a Mechanic. How to track? Go to Dashboard and click My Bookings. Pricing? Type price. Cancel? Type cancel.",
    'sos':       "Press the big red SOS button on the homepage for instant emergency assistance. It connects you to the nearest available mechanic immediately.",
    'support':   "For customer support, use the Contact Us form on the homepage, or call the 24x7 support line shown at the bottom of the website. We are always ready to help.",
    'tutorial':  "New here? No worries! Use the top menu for Home and Features. Top right has Login and Register buttons. After logging in, the dashboard has: Book a Mechanic - book a service; My Bookings - view, cancel or reschedule; Profile - your details; Tow Request - ask for towing; SOS - emergency help. Ask me anything!",
    'howto':     "Step-by-step guide: 1) Book a mechanic - Dashboard > Book a Mechanic. 2) Request towing - Dashboard > Tow Request. 3) Share live location - open booking > Share Location. 4) Track in real time - Dashboard > My Bookings. 5) Emergency support - press the SOS button or type support.",
    'unfamiliar':"No problem! I will guide you step by step. To book a mechanic: open your dashboard and click 'Book a Mechanic', fill in vehicle details and urgency. To track: go to 'My Bookings'. To cancel or reschedule: open a booking and choose Cancel or Reschedule. For towing: use 'Tow Request'. For emergencies: press the red SOS button. For anything else, just ask me!",
    'breakdown': "Sorry to hear that! For a vehicle breakdown, stay calm and move to a safe spot. Book a mechanic with Emergency urgency from your dashboard, or press the SOS button and the nearest mechanic will reach you quickly.",
    'flattyre':  "A flat tire is easy to fix. Book a mechanic with Emergency urgency and mention 'flat tire' in the issue description. Our mechanic will arrive and change the tire on the spot.",
    'deadbattery':"For a dead battery, book a mechanic with Emergency urgency. Our mechanic can jump-start or replace your battery on-site.",
    'emptyfuel': "Out of fuel? Some mechanics offer fuel delivery. Book with Emergency urgency and mention fuel delivery in the issue description.",
    'engine':    "For engine problems, book a mechanic with Emergency urgency and describe the symptoms. Engine issues may need towing, so our mechanic will assess on arrival.",
    'overheat':  "For an overheating vehicle, switch off the engine and let it cool down. Do not open the radiator cap while it is hot. Book a mechanic with Emergency urgency right away.",
    'accident':  "If you have been in an accident, first make sure everyone is safe and move to a safe location. Contact emergency services if anyone is injured, then book a mechanic or press SOS so help reaches you.",
    'stuck':     "If your vehicle is stuck, do not force it. Contact a nearby mechanic through your dashboard or press the SOS button. We will send help to your location.",
    'hello':     "Hello! Welcome to Fix Ride. I am your virtual assistant. How can I help you today?",
    'hi':        "Hi there! I am Fix Ride assistant. Ask me about booking, mechanics, pricing, or tracking your service.",
    'help':      "I can help you with: Booking a mechanic, Tracking your service, Understanding pricing, Registration or Login, Canceling a booking, Towing, Emergency SOS. Type any topic!",
}

DEFAULT_RESPONSES = {
    'en': (
        "I am not sure I understood that. Try asking about: "
        "book, track, payment, cancel, tow, emergency, price, tyre, battery, or type help."
    ),
    'ta': (
        "நான் அதை சரியாக புரிந்துகொள்ளவில்லை. இதைப் பற்றி கேளுங்கள்: "
        "book, track, payment, cancel, tow, emergency, price, tyre, battery, அல்லது help என்று தட்டச்சு செய்யவும்."
    ),
    'hi': (
        "मुझे समझ में नहीं आया। आप इस बारे में पूछ सकते हैं: "
        "book, track, payment, cancel, tow, emergency, price, tyre, battery, या help टाइप करें।"
    ),
    'te': (
        "నాకు అర్థం కాలేదు. దీని గురించి అడగండి: "
        "book, track, payment, cancel, tow, emergency, price, tyre, battery, లేదా help టైప్ చేయండి."
    ),
}

# ── Native-language responses (ta / hi / te) ─────────────────────────────────
# Source of meaning is CHATBOT_RULES above; these are faithful translations.
TRANSLATIONS = {
    'ta': {
        'book':      "மெக்கானிக் பதிவு செய்ய, உங்கள் வாடிக்கையாளர் டாஷ்போர்டுக்குச் சென்று 'Book a Mechanic' என்பதைக் கிளிக் செய்யவும். உங்கள் வாகன வகையை நிரப்பவும், சிக்கலை விவரிக்கவும், அவசரத்தைத் தேர்ந்தெடுக்கவும். எங்கள் அமைப்பு உங்களுக்கு அருகிலுள்ள மெக்கானிக்கை கண்டுபிடிக்கும்!",
        'mechanic':  "எங்கள் மெக்கானிக்குகள் சரிபார்க்கப்பட்ட நிபுணர்கள். நீங்கள் பதிவு செய்தவுடன், அருகிலுள்ள கிடைக்கும் மெக்கானிக் தானாகவே உங்களுக்கு ஒதுக்கப்படுவார்.",
        'track':     "உங்கள் புக்கிங் நிலையை உங்கள் வாடிக்கையாளர் டாஷ்போர்டில் நிகழ்நேரத்தில் கண்காணிக்கலாம். நிலைகள் Pending, Accepted, En Route, Arrived, Completed என மாறும்.",
        'payment':   "இந்த தளத்தில் கட்டணம் உருவகப்படுத்தப்படுகிறது. வேலை முடிந்த பிறகு சேவை கட்டணம் காட்டப்படும். நாங்கள் UPI, அட்டை, மற்றும் சேவையில் பணம் (Cash on Service) ஆதரிக்கிறோம்.",
        'cancel':    "புக்கிங் ரத்து செய்ய, புக்கிங் விவரங்களைத் திறந்து Cancel என்பதைக் கிளிக் செய்யவும். மெக்கானிக் வருவதற்கு முன் ரத்து செய்யலாம்.",
        'reschedule':"புக்கிங்கை மறுதிட்டமிட, புக்கிங் விவரங்களைத் திறந்து Reschedule என்பதைக் கிளிக் செய்யவும். புதிய தேதி மற்றும் நேரத்தைத் தேர்ந்தெடுத்து உறுதிப்படுத்தவும். மெக்கானிக் வருவதற்கு முன் மறுதிட்டமிடலாம்.",
        'review':    "உங்கள் சேவை முடிந்த பிறகு, உங்கள் மெக்கானிக்கிற்கு மதிப்பீடு (1-5 நட்சத்திரங்கள்) மற்றும் கருத்தை அளிக்கலாம்.",
        'register':  "முகப்புப் பக்கத்தில் Register என்பதைக் கிளிக் செய்யவும். உங்கள் பங்கை (வாடிக்கையாளர் அல்லது மெக்கானிக்) தேர்ந்தெடுத்து உங்கள் விவரங்களை நிரப்பவும்.",
        'login':     "முகப்புப் பக்கத்தில் Login என்பதைக் கிளிக் செய்யவும். உங்கள் பயனர்பெயர் மற்றும் கடவுச்சொல்லை உள்ளிடவும். கடவுச்சொல்லை மறந்துவிட்டீர்களா? ஆதரவைத் தொடர்பு கொள்ளவும்.",
        'price':     "சேவை கட்டணங்கள் வேலை வகையைப் பொறுத்து மாறுபடும். வழக்கமான கட்டணங்கள்: அடிப்படை பரிசோதனை ₹200-500, டயர் மாற்றம் ₹300-800, பேட்டரி ஜம்ப் ₹300-600, இன்ஜின் பழுது ₹1000+.",
        'tyre':      "டயர் பிரச்சனைகளுக்கு, நீங்கள் சாலையில் சிக்கியிருந்தால் Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்யவும். சிக்கல் விவரத்தில் டயர் பஞ்சர் எனக் குறிப்பிடவும்.",
        'tire':      "டயர் பிரச்சனைகளுக்கு, நீங்கள் சாலையில் சிக்கியிருந்தால் Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்யவும். சிக்கல் விவரத்தில் டயர் பஞ்சர் எனக் குறிப்பிடவும்.",
        'battery':   "பேட்டரி டிஸ்சார்ஜ் ஆனால், Emergency (அவசரம்) தேர்ந்தெடுக்கவும். எங்கள் மெக்கானிக் இடத்திலேயே ஜம்ப்-ஸ்டார்ட் செய்யலாம் அல்லது பேட்டரியை மாற்றலாம்.",
        'fuel':      "எரிபொருள் தீர்ந்துவிட்டதா? சில மெக்கானிக்குகள் எரிபொருள் விநியோகம் செய்கின்றன. அதை உங்கள் சிக்கல் விவரத்தில் குறிப்பிடவும்.",
        'tow':       "இழுவை (tow) தேவையா? உங்கள் டாஷ்போர்டிலிருந்து Tow Request என்பதற்குச் செல்லவும். உங்கள் இருப்பிடம் மற்றும் வாகன விவரங்களை உள்ளிடவும். டோ டிரக் அனுப்பப்படும்.",
        'location':  "உங்கள் நேரடி இருப்பிடத்தைப் பகிர, உங்கள் புக்கிங் விவரங்களைத் திறந்து Share Location என்பதைக் கிளிக் செய்யவும். இது மெக்கானிக் உங்களை விரைவாகக் கண்டுபிடிக்க உதவும்.",
        'emergency': "அவசரத்திற்கு, முகப்புப் பக்கத்தில் உள்ள சிவப்பு SOS பொத்தானை அழுத்தவும். அல்லது உங்கள் டாஷ்போர்டிலிருந்து Emergency (அவசரம்) நிலையுடன் பதிவு செய்யலாம்.",
        'navigate':  "வழிசெலுத்த பக்க மெனுவை (sidebar) பயன்படுத்தவும். Dashboard கண்ணோட்டத்தைக் காட்டுகிறது, Bookings உங்கள் சேவை வரலாற்றைக் காட்டுகிறது, Profile உங்கள் கணக்கு விவரங்களைக் காட்டுகிறது.",
        'faq':       "பொதுவான கேள்விகள்: எப்படி பதிவு செய்வது? டாஷ்போர்டில் Book a Mechanic என்பதைக் கிளிக் செய்யவும். எப்படி கண்காணிப்பது? டாஷ்போர்டில் My Bookings என்பதைக் கிளிக் செய்யவும். விலை? price என்று தட்டச்சு செய்யவும். ரத்து செய்ய? cancel என்று தட்டச்சு செய்யவும்.",
        'sos':       "முகப்புப் பக்கத்தில் உள்ள பெரிய சிவப்பு SOS பொத்தானை அழுத்தவும். இது உங்களை உடனடியாக அருகிலுள்ள மெக்கானிக்குடன் இணைக்கிறது.",
        'support':   "வாடிக்கையாளர் ஆதரவிற்கு, முகப்புப் பக்கத்தில் உள்ள Contact Us படிவத்தைப் பயன்படுத்தவும், அல்லது இணையதளத்தின் கீழே காட்டப்பட்டுள்ள 24x7 ஆதரவு எண்ணை அழைக்கவும். நாங்கள் எப்போதும் உதவ தயாராக இருக்கிறோம்.",
        'tutorial':  "புதியவரா? அதைப் பற்றி கவலை வேண்டாம்! மேல் மெனு மூலம் முகப்பு, அம்சங்கள் பக்கம் செல்லலாம். மேல் வலதுபுறத்தில் Login மற்றும் Register பொத்தான்கள் உள்ளன. உள்நுழைந்த பிறகு டாஷ்போர்டில்: Book a Mechanic - சேவையைப் பதிவு செய்ய; My Bookings - புக்கிங் பார்க்க/ரத்து/மறுதிட்டமிட; Profile - உங்கள் விவரங்கள்; Tow Request - இழுவை கோர; SOS - அவசர உதவி. எந்த சந்தேகமும் இருந்தால் என்னிடம் கேளுங்கள்!",
        'howto':     "படிப்படியான வழிகாட்டி: 1) மெக்கானிக் பதிவு - டாஷ்போர்டில் Book a Mechanic. 2) இழுவை (tow) - டாஷ்போர்டில் Tow Request. 3) இருப்பிடம் பகிர்வு - புக்கிங் விவரங்களில் Share Location. 4) நிகழ்நேர கண்காணிப்பு - My Bookings. 5) அவசர ஆதரவு - SOS பொத்தான் அல்லது support என தட்டச்சு செய்யவும்.",
        'unfamiliar': "கவலை வேண்டாம்! நான் படிப்படியாக வழிகாட்டுகிறேன். மெக்கானிக் பதிவு செய்ய: டாஷ்போர்டை திறந்து 'Book a Mechanic' என்பதை கிளிக் செய்யவும், வாகன விவரங்கள் மற்றும் அவசரத்தை நிரப்பவும். கண்காணிக்க: 'My Bookings' செல்லவும். ரத்து/மறுதிட்டமிட: புக்கிங்கை திறந்து Cancel அல்லது Reschedule தேர்வு செய்யவும். இழுவைக்கு: 'Tow Request' பயன்படுத்தவும். அவசரத்திற்கு: சிவப்பு SOS பொத்தானை அழுத்தவும். மேலும் உதவிக்கு என்னிடம் கேளுங்கள்!",
        'breakdown': "மன்னிக்கவும், இது கவலை அளிக்கும் செய்தி! வாகனம் பழுதானால், அமைதியாக இருந்து பாதுகாப்பான இடத்திற்கு செல்லவும். உங்கள் டாஷ்போர்டிலிருந்து Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்யவும், அல்லது SOS பொத்தானை அழுத்தவும். அருகிலுள்ள மெக்கானிக் உங்களுக்கு விரைவாக வருவார்.",
        'flattyre': "டயர் பஞ்சர் எளிதாக சரிசெய்யக்கூடியது. Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்து, சிக்கல் விவரத்தில் 'பஞ்சர் டயர்' என்று குறிப்பிடவும். எங்கள் மெக்கானிக் உடனே வந்து டயரை மாற்றுவார்.",
        'deadbattery': "பேட்டரி டிஸ்சார்ஜ் ஆகியுள்ளதா? Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்யவும். எங்கள் மெக்கானிக் இடத்திலேயே ஜம்ப்-ஸ்டார்ட் செய்யலாம் அல்லது பேட்டரியை மாற்றலாம்.",
        'emptyfuel': "எரிபொருள் தீர்ந்துவிட்டதா? சில மெக்கானிக்குகள் எரிபொருள் விநியோகம் செய்கின்றன. Emergency (அவசரம்) நிலையுடன் பதிவு செய்து, சிக்கல் விவரத்தில் எரிபொருள் விநியோகம் என்று குறிப்பிடவும்.",
        'engine': "இன்ஜின் பிரச்சனைக்கு, Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்து அறிகுறிகளை விவரிக்கவும். இன்ஜின் பிரச்சனைகளுக்கு இழுவை தேவைப்படலாம், எனவே எங்கள் மெக்கானிக் வந்தவுடன் மதிப்பிடுவார்.",
        'overheat': "வாகனம் அதிக வெப்பமடைந்தால், இன்ஜினை அணைத்து குளிர்விக்க விடுங்கள். வெப்பமாக இருக்கும் போது ரேடியேட்டர் மூடியை திறக்க வேண்டாம். உடனடியாக Emergency (அவசரம்) நிலையுடன் மெக்கானிக்கை பதிவு செய்யவும்.",
        'accident': "விபத்து ஏற்பட்டால், முதலில் அனைவரும் பாதுகாப்பாக இருப்பதை உறுதிசெய்து பாதுகாப்பான இடத்திற்கு செல்லவும். யாருக்கும் காயம் ஏற்பட்டால் உடனடியாக அவசர சேவைகளை அழைக்கவும். பிறகு மெக்கானிக்கை பதிவு செய்யவும் அல்லது SOS பொத்தானை அழுத்தவும்.",
        'stuck': "உங்கள் வாகனம் சிக்கிக்கொண்டால், பலமாக முயற்சிக்க வேண்டாம். உங்கள் டாஷ்போர்டு வழியாக அருகிலுள்ள மெக்கானிக்கை தொடர்பு கொள்ளவும் அல்லது SOS பொத்தானை அழுத்தவும். நாங்கள் உங்கள் இருப்பிடத்திற்கு உதவி அனுப்புவோம்.",
        'hello':     "வணக்கம்! Fix Ride க்கு வரவேற்கிறோம். நான் உங்கள் மெய்நிகர் உதவியாளர். இன்று உங்களுக்கு எப்படி உதவ முடியும்?",
        'hi':        "வணக்கம்! நான் Fix Ride உதவியாளர். புக்கிங், மெக்கானிக், விலை அல்லது உங்கள் சேவையை கண்காணிப்பது பற்றி என்னிடம் கேளுங்கள்.",
        'help':      "நான் உங்களுக்கு உதவ முடியும்: மெக்கானிக் பதிவு, சேவை கண்காணிப்பு, விலையைப் புரிந்துகொள்ளுதல், பதிவு அல்லது உள்நுழைவு, புக்கிங் ரத்து, இழுவை (tow), அவசர SOS. எந்த தலைப்பையும் தட்டச்சு செய்யுங்கள்!",
    },
    'hi': {
        'book':      "मैकेनिक बुक करने के लिए, अपने कस्टमर डैशबोर्ड पर जाएं और 'Book a Mechanic' पर क्लिक करें। अपने वाहन का प्रकार भरें, समस्या बताएं और urgency चुनें। हमारा सिस्टम आपके लिए निकटतम मैकेनिक ढूंढ लेगा!",
        'mechanic':  "हमारे मैकेनिक सत्यापित पेशेवर हैं। एक बार बुक करने पर, निकटतम उपलब्ध मैकेनिक स्वतः आपको असाइन हो जाएगा।",
        'track':     "आप अपनी बुकिंग स्थिति को अपने कस्टमर डैशबोर्ड पर रियल-टाइम में ट्रैक कर सकते हैं। स्थिति Pending से Accepted, En Route, Arrived और Completed तक बदलती है।",
        'payment':   "इस प्लेटफॉर्म पर भुगतान सिमुलेटेड है। काम पूरा होने के बाद सेवा शुल्क दिखाई देगा। हम UPI, कार्ड और कैश ऑन सर्विस का समर्थन करते हैं।",
        'cancel':    "बुकिंग रद्द करने के लिए, बुकिंग विवरण खोलें और Cancel पर क्लिक करें। मैकेनिक के पहुंचने से पहले आप रद्द कर सकते हैं।",
        'reschedule':"बुकिंग पुनर्निर्धारित करने के लिए, बुकिंग विवरण खोलें और Reschedule पर क्लिक करें। नई तारीख और समय चुनें, फिर पुष्टि करें। मैकेनिक के पहुंचने से पहले आप पुनर्निर्धारित कर सकते हैं।",
        'review':    "आपकी सेवा पूरी होने के बाद, आप अपने मैकेनिक के लिए रेटिंग (1-5 स्टार) और टिप्पणी दे सकते हैं।",
        'register':  "होमपेज पर Register पर क्लिक करें। अपनी भूमिका (कस्टमर या मैकेनिक) चुनें और अपना विवरण भरें।",
        'login':     "होमपेज पर Login पर क्लिक करें। अपना यूजरनेम और पासवर्ड डालें। पासवर्ड भूल गए? सहायता से संपर्क करें।",
        'price':     "सेवा शुल्क काम के प्रकार के अनुसार भिन्न होते हैं। सामान्य शुल्क: बेसिक जांच ₹200-500, टायर बदलना ₹300-800, बैटरी जंप ₹300-600, इंजन मरम्मत ₹1000+।",
        'tyre':      "टायर की समस्या के लिए, यदि आप फंसे हैं तो Emergency urgency के साथ मैकेनिक बुक करें। समस्या विवरण में फ्लैट टायर लिखें।",
        'tire':      "टायर की समस्या के लिए, यदि आप फंसे हैं तो Emergency urgency के साथ मैकेनिक बुक करें। समस्या विवरण में फ्लैट टायर लिखें।",
        'battery':   "बैटरी डेड होने पर, Emergency urgency चुनें। हमारा मैकेनिक साइट पर ही जंप-स्टार्ट या बैटरी बदल सकता है।",
        'fuel':      "ईंधन खत्म हो रहा है? कुछ मैकेनिक ईंधन वितरण की पेशकश करते हैं। इसे अपने समस्या विवरण में लिखें।",
        'tow':       "टोइंग चाहिए? अपने डैशबोर्ड से Tow Request पर जाएं। अपना स्थान और वाहन विवरण दर्ज करें। टो ट्रक भेजा जाएगा।",
        'location':  "अपना लाइव स्थान साझा करने के लिए, अपना बुकिंग विवरण खोलें और Share Location पर क्लिक करें। इससे मैकेनिक को आप जल्दी मिलेंगे।",
        'emergency': "आपातकाल के लिए, होमपेज पर लाल SOS बटन दबाएं। आप अपने डैशबोर्ड से Emergency urgency के साथ भी बुक कर सकते हैं।",
        'navigate':  "नेविगेट करने के लिए साइडबार मेनू का उपयोग करें। Dashboard अवलोकन दिखाता है, Bookings आपकी सेवा इतिहास दिखाता है, Profile आपकी खाता जानकारी दिखाता है।",
        'faq':       "सामान्य प्रश्न: कैसे बुक करें? डैशबोर्ड पर जाएं और Book a Mechanic पर क्लिक करें। कैसे ट्रैक करें? डैशबोर्ड पर My Bookings पर क्लिक करें। मूल्य? price टाइप करें। रद्द? cancel टाइप करें।",
        'sos':       "होमपेज पर बड़ा लाल SOS बटन दबाएं। यह आपको तुरंत निकटतम उपलब्ध मैकेनिक से जोड़ता है।",
        'support':   "ग्राहक सहायता के लिए, होमपेज पर Contact Us फॉर्म का उपयोग करें, या वेबसाइट के नीचे दिखाई गई 24x7 सहायता लाइन पर कॉल करें। हम हमेशा मदद के लिए तैयार हैं।",
        'tutorial':  "नए हैं? कोई बात नहीं! ऊपर मेनू से Home और Features पेज देखें। ऊपर दाईं ओर Login और Register बटन हैं। लॉगिन के बाद डैशबोर्ड में: Book a Mechanic - सेवा बुक करें; My Bookings - बुकिंग देखें/रद्द/पुनर्निर्धारित करें; Profile - आपका विवरण; Tow Request - टोइंग मांगें; SOS - आपातकालीन मदद। कोई भी संदेह हो तो मुझसे पूछें!",
        'howto':     "चरण-दर-चरण मार्गदर्शिका: 1) मैकेनिक बुक - डैशबोर्ड पर Book a Mechanic। 2) टोइंग - डैशबोर्ड पर Tow Request। 3) स्थान साझा - बुकिंग विवरण में Share Location। 4) रियल-टाइम ट्रैकिंग - My Bookings। 5) आपातकालीन सहायता - SOS बटन या support टाइप करें।",
        'unfamiliar': "कोई बात नहीं! मैं कदम-दर-कदम मार्गदर्शन करूंगा। मैकेनिक बुक करने के लिए: डैशबोर्ड खोलें और 'Book a Mechanic' पर क्लिक करें, वाहन विवरण और urgency भरें। ट्रैक करने के लिए: 'My Bookings' पर जाएं। रद्द/पुनर्निर्धारित करने के लिए: बुकिंग खोलें और Cancel या Reschedule चुनें। टोइंग के लिए: 'Tow Request' उपयोग करें। आपातकाल के लिए: लाल SOS बटन दबाएं। और मदद के लिए मुझसे पूछें!",
        'breakdown': "बहुत बुरा हुआ! वाहन खराब होने पर शांत रहें और सुरक्षित स्थान पर जाएं। अपने डैशबोर्ड से Emergency urgency के साथ मैकेनिक बुक करें, या SOS बटन दबाएं। निकटतम मैकेनिक तुरंत आपके पास आएगा।",
        'flattyre': "फ्लैट टायर आसानी से ठीक हो जाता है। Emergency urgency के साथ मैकेनिक बुक करें और समस्या विवरण में 'फ्लैट टायर' लिखें। हमारा मैकेनिक आकर टायर बदल देगा।",
        'deadbattery': "बैटरी डेड हो गई है? Emergency urgency के साथ मैकेनिक बुक करें। हमारा मैकेनिक साइट पर ही जंप-स्टार्ट या बैटरी बदल सकता है।",
        'emptyfuel': "ईंधन खत्म हो गया? कुछ मैकेनिक ईंधन वितरण की पेशकश करते हैं। Emergency urgency के साथ बुक करें और समस्या विवरण में ईंधन वितरण लिखें।",
        'engine': "इंजन की समस्या के लिए Emergency urgency के साथ मैकेनिक बुक करें और लक्षण बताएं। इंजन की समस्या में टोइंग की जरूरत पड़ सकती है, मैकेनिक आकर मूल्यांकन करेगा।",
        'overheat': "वाहन ज़्यादा गर्म होने पर इंजन बंद कर दें और ठंडा होने दें। गर्म होने पर रेडिएटर का ढक्कन न खोलें। तुरंत Emergency urgency के साथ मैकेनिक बुक करें।",
        'accident': "दुर्घटना होने पर पहले सभी की सुरक्षा सुनिश्चित करें और सुरक्षित स्थान पर जाएं। किसी को चोट लगी हो तो तुरंत आपातकालीन सेवाओं को बुलाएं, फिर मैकेनिक बुक करें या SOS दबाएं।",
        'stuck': "वाहन फंस गया है तो ज़बरदस्ती न करें। अपने डैशबोर्ड से निकटतम मैकेनिक से संपर्क करें या SOS बटन दबाएं। हम आपके स्थान पर मदद भेजेंगे।",
        'hello':     "नमस्ते! Fix Ride में आपका स्वागत है। मैं आपका वर्चुअल सहायक हूं। आज मैं आपकी कैसे मदद कर सकता हूं?",
        'hi':        "नमस्ते! मैं Fix Ride सहायक हूं। बुकिंग, मैकेनिक, मूल्य या अपनी सेवा ट्रैक करने के बारे में मुझसे पूछें।",
        'help':      "मैं आपकी मदद कर सकता हूं: मैकेनिक बुक करना, सेवा ट्रैक करना, मूल्य समझना, पंजीकरण या लॉगिन, बुकिंग रद्द करना, टोइंग, आपातकालीन SOS। कोई भी विषय टाइप करें!",
    },
    'te': {
        'book':      "మెకానిక్ను బుక్ చేయడానికి, మీ కస్టమర్ డాష్బోర్డ్కు వెళ్లి 'Book a Mechanic' క్లిక్ చేయండి. మీ వాహన రకాన్ని నింపండి, సమస్యను వివరించండి మరియు అత్యవసరాన్ని ఎంచుకోండి. మా సిస్టమ్ మీకు దగ్గరి మెకానిక్ను కనుగొంటుంది!",
        'mechanic':  "మా మెకానిక్లు ధృవీకరించబడిన నిపుణులు. మీరు బుక్ చేసిన తర్వాత, సమీప అందుబాటులో ఉన్న మెకానిక్ స్వయంచాలకంగా మీకు కేటాయించబడతారు.",
        'track':     "మీ బుకింగ్ స్థితిని మీ కస్టమర్ డాష్బోర్డ్లో రియల్-టైమ్లో ట్రాక్ చేయవచ్చు. స్థితి Pending నుండి Accepted, En Route, Arrived, Completed వరకు మారుతుంది.",
        'payment':   "ఈ ప్లాట్ఫారమ్లో చెల్లింపు అనుకరించబడుతుంది. పని పూర్తయిన తర్వాత సేవా రుసుము కనిపిస్తుంది. మేము UPI, కార్డ్ మరియు క్యాష్ ఆన్ సర్వీస్కు మద్దతు ఇస్తాము.",
        'cancel':    "బుకింగ్ను రద్దు చేయడానికి, బుకింగ్ వివరాలను తెరిచి Cancel క్లిక్ చేయండి. మెకానిక్ రాకముందే మీరు రద్దు చేయవచ్చు.",
        'reschedule':"బుకింగ్ను రీషెడ్యూల్ చేయడానికి, బుకింగ్ వివరాలను తెరిచి Reschedule క్లిక్ చేయండి. కొత్త తేదీ మరియు సమయాన్ని ఎంచుకుని నిర్ధారించండి. మెకానిక్ రాకముందే మీరు రీషెడ్యూల్ చేయవచ్చు.",
        'review':    "మీ సేవ పూర్తయిన తర్వాత, మీ మెకానిక్కు రేటింగ్ (1-5 నక్షత్రాలు) మరియు వ్యాఖ్యను ఇవ్వవచ్చు.",
        'register':  "హోమ్పేజీలో Register క్లిక్ చేయండి. మీ పాత్రను (కస్టమర్ లేదా మెకానిక్) ఎంచుకుని మీ వివరాలను నింపండి.",
        'login':     "హోమ్పేజీలో Login క్లిక్ చేయండి. మీ యూజర్నేమ్ మరియు పాస్వర్డ్ను నమోదు చేయండి. పాస్వర్డ్ మర్చిపోయారా? మద్దతును సంప్రదించండి.",
        'price':     "సేవా రుసుములు పని రకాన్ని బట్టి మారుతూ ఉంటాయి. సాధారణ రుసుములు: ప్రాథమిక తనిఖీ ₹200-500, టైర్ మార్పు ₹300-800, బ్యాటరీ జంప్ ₹300-600, ఇంజిన్ మరమ్మత్తు ₹1000+.",
        'tyre':      "టైర్ సమస్యల కోసం, మీరు చిక్కుకున్నట్లయితే Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేయండి. సమస్య వివరణలో టైర్ పంక్చర్ అని పేర్కొనండి.",
        'tire':      "టైర్ సమస్యల కోసం, మీరు చిక్కుకున్నట్లయితే Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేయండి. సమస్య వివరణలో టైర్ పంక్చర్ అని పేర్కొనండి.",
        'battery':   "బ్యాటరీ డెడ్ అయితే, Emergency ఎంచుకోండి. మా మెకానిక్ సైట్లోనే జంప్-స్టార్ట్ చేయవచ్చు లేదా బ్యాటరీని మార్చవచ్చు.",
        'fuel':      "ఇంధనం అయిపోతోందా? కొంతమంది మెకానిక్లు ఇంధన డెలివరీ అందిస్తారు. మీ సమస్య వివరణలో దానిని పేర్కొనండి.",
        'tow':       "టోవింగ్ కావాలా? మీ డాష్బోర్డ్ నుండి Tow Requestకు వెళ్లండి. మీ స్థానం మరియు వాహన వివరాలను నమోదు చేయండి. టో ట్రక్ పంపబడుతుంది.",
        'location':  "మీ లైవ్ స్థానాన్ని షేర్ చేయడానికి, మీ బుకింగ్ వివరాలను తెరిచి Share Location క్లిక్ చేయండి. ఇది మెకానిక్ను త్వరగా కనుగొనడంలో సహాయపడుతుంది.",
        'emergency': "అత్యవసరానికి, హోమ్పేజీలోని ఎరుపు SOS బటన్ను నొక్కండి. మీరు డాష్బోర్డ్ నుండి Emergency అత్యవసరంతో కూడా బుక్ చేయవచ్చు.",
        'navigate':  "నావిగేట్ చేయడానికి సైడ్బార్ మెనుని ఉపయోగించండి. Dashboard అవలోకనాన్ని చూపుతుంది, Bookings మీ సేవా చరిత్రను చూపుతుంది, Profile మీ ఖాతా వివరాలను చూపుతుంది.",
        'faq':       "సాధారణ ప్రశ్నలు: ఎలా బుక్ చేయాలి? డాష్బోర్డ్కు వెళ్లి Book a Mechanic క్లిక్ చేయండి. ఎలా ట్రాక్ చేయాలి? డాష్బోర్డ్లో My Bookings క్లిక్ చేయండి. ధర? price టైప్ చేయండి. రద్దు? cancel టైప్ చేయండి.",
        'sos':       "హోమ్పేజీలోని పెద్ద ఎరుపు SOS బటన్ను నొక్కండి. ఇది మిమ్మల్ని వెంటనే సమీప అందుబాటులో ఉన్న మెకానిక్తో కలుపుతుంది.",
        'support':   "కస్టమర్ సపోర్ట్ కోసం, హోమ్పేజీలోని Contact Us ఫారమ్ను ఉపయోగించండి, లేదా వెబ్సైట్ దిగువన చూపబడిన 24x7 సపోర్ట్ లైన్కు కాల్ చేయండి. మేము ఎల్లప్పుడూ సహాయం చేయడానికి సిద్ధంగా ఉన్నాము.",
        'tutorial':  "కొత్తవారా? ఫర్వాలేదు! పైన మెనూ ద్వారా Home మరియు Features పేజీలను చూడండి. పై కుడి వైపున Login మరియు Register బటన్లు ఉన్నాయి. లాగిన్ తర్వాత డాష్బోర్డ్లో: Book a Mechanic - సేవను బుక్ చేయండి; My Bookings - బుకింగ్ చూడండి/రద్దు/రీషెడ్యూల్; Profile - మీ వివరాలు; Tow Request - టోవింగ్ అడగండి; SOS - అత్యవసర సహాయం. ఏదైనా సందేహం ఉంటే నన్ను అడగండి!",
        'howto':     "దశలవారీ మార్గదర్శి: 1) మెకానిక్ బుక్ - డాష్బోర్డ్లో Book a Mechanic. 2) టోవింగ్ - డాష్బోర్డ్లో Tow Request. 3) స్థానం షేర్ - బుకింగ్ వివరాలలో Share Location. 4) రియల్-టైమ్ ట్రాకింగ్ - My Bookings. 5) అత్యవసర సహాయం - SOS బటన్ లేదా support టైప్ చేయండి.",
        'unfamiliar': "ఫర్వాలేదు! నేను దశలవారీగా మార్గనిర్దేశం చేస్తాను. మెకానిక్ను బుక్ చేయడానికి: డాష్బోర్డ్ తెరిచి 'Book a Mechanic' క్లిక్ చేయండి, వాహన వివరాలు మరియు అత్యవసరాన్ని నింపండి. ట్రాక్ చేయడానికి: 'My Bookings'కి వెళ్లండి. రద్దు/రీషెడ్యూల్: బుకింగ్ తెరిచి Cancel లేదా Reschedule ఎంచుకోండి. టోవింగ్: 'Tow Request' ఉపయోగించండి. అత్యవసరం: ఎరుపు SOS బటన్ నొక్కండి. మరింత సహాయానికి నన్ను అడగండి!",
        'breakdown': "బాధపడకండి! వాహనం చెడిపోయినా, ప్రశాంతంగా ఉండి సురక్షితమైన చోటుకు వెళ్లండి. మీ డాష్బోర్డ్ నుండి Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేయండి లేదా SOS బటన్ నొక్కండి. దగ్గరి మెకానిక్ వెంటనే మీ వద్దకు వస్తారు.",
        'flattyre': "టైర్ పంక్చర్ సులభంగా పరిష్కరించబడుతుంది. Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేసి, సమస్య వివరణలో 'పంక్చర్ టైర్' అని పేర్కొనండి. మా మెకానిక్ వచ్చి టైర్ మారుస్తారు.",
        'deadbattery': "బ్యాటరీ డెడ్ అయిందా? Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేయండి. మా మెకానిక్ సైట్లోనే జంప్-స్టార్ట్ లేదా బ్యాటరీ మార్పు చేయవచ్చు.",
        'emptyfuel': "ఇంధనం అయిపోయిందా? కొంతమంది మెకానిక్లు ఇంధన డెలివరీ అందిస్తారు. Emergency అత్యవసరంతో బుక్ చేసి, సమస్య వివరణలో ఇంధన డెలివరీ అని పేర్కొనండి.",
        'engine': "ఇంజిన్ సమస్యకు Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేసి లక్షణాలను వివరించండి. ఇంజిన్ సమస్యలకు టోవింగ్ అవసరం కావచ్చు, మా మెకానిక్ వచ్చి అంచనా వేస్తారు.",
        'overheat': "వాహనం వేడెక్కితే ఇంజిన్ ఆపేసి చల్లబరచండి. వేడిగా ఉన్నప్పుడు రేడియేటర్ మూతను తెరవకండి. వెంటనే Emergency అత్యవసరంతో మెకానిక్ను బుక్ చేయండి.",
        'accident': "ప్రమాదం జరిగితే ముందు అందరూ సురక్షితంగా ఉన్నారో నిర్ధారించుకుని సురక్షితమైన చోటుకు వెళ్లండి. ఎవరికైనా గాయమైతే వెంటనే అత్యవసర సేవలకు కాల్ చేయండి, తర్వాత మెకానిక్ను బుక్ చేయండి లేదా SOS నొక్కండి.",
        'stuck': "వాహనం ఇరుక్కుంటే బలవంతంగా ప్రయత్నించకండి. మీ డాష్బోర్డ్ ద్వారా దగ్గరి మెకానిక్ను సంప్రదించండి లేదా SOS బటన్ నొక్కండి. మేము మీ స్థానానికి సహాయం పంపుతాము.",
        'hello':     "నమస్కారం! Fix Rideకి స్వాగతం. నేను మీ వర్చువల్ అసిస్టెంట్. ఈరోజు నేను మీకు ఎలా సహాయం చేయగలను?",
        'hi':        "నమస్కారం! నేను Fix Ride అసిస్టెంట్. బుకింగ్, మెకానిక్, ధర లేదా మీ సేవను ట్రాక్ చేయడం గురించి నన్ను అడగండి.",
        'help':      "నేను మీకు సహాయం చేయగలను: మెకానిక్ బుకింగ్, సేవ ట్రాకింగ్, ధర అర్థం చేసుకోవడం, నమోదు లేదా లాగిన్, బుకింగ్ రద్దు, టోవింగ్, అత్యవసర SOS. ఏదైనా టాపిక్ టైప్ చేయండి!",
    },
}

# ── Multilingual keyword to English rule-key mappings ────────────────────────
LANG_KEYWORDS = {
    'ta': {
        'மெக்கானிக்கை அழைப்ப': 'book', 'அழைப்பது': 'book',
        'புக்': 'book', 'புக்கிங்': 'book', 'மெக்கானிக்': 'mechanic',
        'ட்ராக்': 'track', 'கண்காணி': 'track', 'ரத்து': 'cancel',
        'மறுதிட்டம்': 'reschedule', 'ரீஷெட்யூல்': 'reschedule',
        'விலை': 'price', 'கட்டணம்': 'price', 'டயர்': 'tyre',
        'பேட்டரி': 'battery', 'எரிபொருள்': 'fuel', 'இழுவை': 'tow',
        'அவசரம்': 'emergency', 'சாசு': 'sos', 'உதவி': 'help',
        'வணக்கம்': 'hello', 'ஹலோ': 'hello', 'பதிவு': 'register',
        'உள்நுழை': 'login', 'இருப்பிடம்': 'location', 'கட்டணம்செய்': 'payment',
        'ஆதரவு': 'support', 'தொடர்பு': 'support', 'பயிற்சி': 'tutorial',
        'வழிகாட்டி': 'howto', 'படிகள்': 'howto', 'மதிப்பீடு': 'review',
        'பிரேக்டவுன்': 'breakdown', 'நின்றுவிட்ட': 'breakdown',
        'பஞ்சர்': 'flattyre', 'டிஸ்சார்ஜ்': 'deadbattery',
        'என்ஜின்': 'engine', 'இன்ஜின்': 'engine',
        'வெப்பமடைந்த': 'overheat', 'வெப்பம்': 'overheat', 'ஹீட்': 'overheat',
        'விபத்து': 'accident', 'சிக்கி': 'stuck', 'மாட்டி': 'stuck',
        'எரிபொருள் தீர்ந்த': 'emptyfuel', 'பயன்படுத்த': 'unfamiliar',
        'தெரியாது': 'unfamiliar', 'கார்': 'breakdown',
    },
    'hi': {
        'बुक': 'book', 'बुकिंग': 'book', 'मैकेनिक': 'mechanic',
        'ट्रैक': 'track', 'रद्द': 'cancel', 'पुनर्निर्धारित': 'reschedule',
        'रीशेड्यूल': 'reschedule', 'कीमत': 'price', 'टायर': 'tyre',
        'बैटरी': 'battery', 'ईंधन': 'fuel', 'टो': 'tow',
        'आपातकाल': 'emergency', 'एसओएस': 'sos', 'मदद': 'help',
        'नमस्ते': 'hello', 'हैलो': 'hello', 'पंजीकरण': 'register',
        'लॉगिन': 'login', 'स्थान': 'location', 'भुगतान': 'payment',
        'सहायता': 'support', 'संपर्क': 'support', 'ट्यूटोरियल': 'tutorial',
        'निर्देश': 'tutorial', 'कदम': 'howto', 'गाइड': 'howto',
        'समीक्षा': 'review', 'खराब': 'breakdown', 'ब्रेकडाउन': 'breakdown',
        'फ्लैट टायर': 'flattyre', 'पंक्चर': 'flattyre',
        'डेड बैटरी': 'deadbattery', 'इंजन': 'engine',
        'ओवरहीट': 'overheat', 'गर्म': 'overheat', 'दुर्घटना': 'accident',
        'एक्सीडेंट': 'accident', 'फंस': 'stuck', 'अटक': 'stuck',
        'ईंधन खत्म': 'emptyfuel', 'पेट्रोल खत्म': 'emptyfuel',
        'पता नहीं': 'unfamiliar', 'कैसे इस्तेमाल': 'unfamiliar',
        'कैसे उपयोग': 'unfamiliar',
    },
    'te': {
        'బుక్': 'book', 'బుకింగ్': 'book', 'మెకానిక్': 'mechanic',
        'ట్రాక్': 'track', 'రద్దు': 'cancel', 'రీషెడ్యూల్': 'reschedule',
        'తిరిగి': 'reschedule', 'ధర': 'price', 'టైర్': 'tyre',
        'బ్యాటరీ': 'battery', 'ఇంధనం': 'fuel', 'టో': 'tow',
        'అత్యవసరం': 'emergency', 'ఎస్ఓఎస్': 'sos', 'సహాయం': 'help',
        'హలో': 'hello', 'నమస్కారం': 'hello', 'నమోదు': 'register',
        'లాగిన్': 'login', 'స్థానం': 'location', 'చెల్లింపు': 'payment',
        'సపోర్ట్': 'support', 'సంప్రదించు': 'support', 'ట్యుటోరియల్': 'tutorial',
        'గైడ్': 'howto', 'దశలు': 'howto', 'మార్గదర్శి': 'howto',
        'సమీక్ష': 'review', 'బ్రేక్డౌన్': 'breakdown', 'నిలిచిపోయింది': 'breakdown',
        'చెడిపోయింది': 'breakdown', 'పంక్చర్': 'flattyre',
        'డెడ్ బ్యాటరీ': 'deadbattery', 'ఇంజిన్': 'engine',
        'వేడెక్కుతోంది': 'overheat', 'ఓవర్హీట్': 'overheat',
        'ప్రమాదం': 'accident', 'యాక్సిడెంట్': 'accident',
        'ఇరుక్కు': 'stuck', 'చిక్కుకు': 'stuck',
        'ఇంధనం అయిపోయింది': 'emptyfuel', 'తెలియదు': 'unfamiliar',
        'ఎలా ఉపయోగించాలి': 'unfamiliar',
    },
}


def detect_language(text):
    """Detect language from the script used in the text."""
    if re.search(r'[\u0B80-\u0BFF]', text):
        return 'ta'      # Tamil
    if re.search(r'[\u0C00-\u0C7F]', text):
        return 'te'      # Telugu
    if re.search(r'[\u0900-\u097F]', text):
        return 'hi'      # Hindi / Devanagari
    return 'en'


# Common inflected forms so whole-word matching keeps the right intent.
ALIASES = {
    'booking': 'book', 'bookings': 'book', 'tracking': 'track',
    'pricing': 'price', 'cancelling': 'cancel', 'cancellation': 'cancel',
    'rescheduling': 'reschedule', 'towing': 'tow', 'faqs': 'faq',
    'payments': 'payment', 'registering': 'register', 'logging': 'login',
    'navigation': 'navigate', 'location': 'location', 'reviews': 'review',
    'broken': 'breakdown', 'flat': 'flattyre', 'dead': 'deadbattery',
    'empty': 'emptyfuel', 'overheating': 'overheat', 'app': 'unfamiliar',
}

# Multi-word phrases (checked before the substring fallback).
PHRASES = {
    "don't know": 'unfamiliar', "do not know": 'unfamiliar',
    "dont know": 'unfamiliar', "how do i use": 'unfamiliar',
    "how to use this app": 'unfamiliar', "not familiar": 'unfamiliar',
    "new to this": 'unfamiliar', "first time": 'unfamiliar',
    "broken down": 'breakdown', "break down": 'breakdown',
    "flat tyre": 'flattyre', "flat tire": 'flattyre',
    "out of fuel": 'emptyfuel', "no fuel": 'emptyfuel',
}


def _match_rule_key(message_lower):
    tokens = set(re.findall(r"[a-z']+", message_lower))

    # 1) Exact whole-word match (avoids "booking" hitting the 'book' rule)
    for keyword in CHATBOT_RULES:
        if keyword in tokens:
            return keyword

    # 2) Inflected aliases matched as whole words
    for alias, target in ALIASES.items():
        if alias in tokens:
            return target

    # 3) Multi-word phrases (emergency / beginner-friendly intent)
    for phrase, target in PHRASES.items():
        if phrase in message_lower:
            return target

    # 4) Substring fallback (preserves previous behaviour for longer keywords)
    for keyword in CHATBOT_RULES:
        if len(keyword) >= 3 and keyword in message_lower:
            return keyword
    return None


def _match_native_key(message_lower, lang_code):
    native_map = LANG_KEYWORDS.get(lang_code, {})
    for native_kw, en_key in native_map.items():
        if native_kw in message_lower:
            return en_key
    return None


def _get_reply(message_lower, lang_code):
    """Match the intent and return it translated into lang_code."""
    detected = detect_language(message_lower)

    # 1. Native keywords for the script the user typed in
    key = _match_native_key(message_lower, detected) if detected != 'en' else None

    # 2. Native keywords for the response language (typed in another script)
    if key is None and lang_code != 'en':
        key = _match_native_key(message_lower, lang_code)

    # 3. Fall back to English keywords
    if key is None:
        key = _match_rule_key(message_lower)

    if key:
        return TRANSLATIONS.get(lang_code, {}).get(key) or CHATBOT_RULES[key]
    return None


@api_view(['POST'])
@permission_classes([AllowAny])
def chatbot_response(request):
    message = request.data.get('message', '').strip()
    auto = bool(request.data.get('auto_detect', True))

    if not message:
        return Response({'reply': "Please type a message.", 'lang': 'en'})

    # Always auto-detect the language from the user's message text.
    # This ensures the AI replies in whichever language the user spoke/typed.
    if auto:
        lang = detect_language(message)
    else:
        requested = (request.data.get('lang', 'en') or 'en').lower().split('-')[0]
        lang = requested if requested in SUPPORTED_LANGS else detect_language(message)

    msg_lower = message.lower()
    reply = _get_reply(msg_lower, lang)
    if reply is None:
        reply = DEFAULT_RESPONSES.get(lang, DEFAULT_RESPONSES['en'])

    return Response({'reply': reply, 'lang': lang, 'auto_detect': auto})
