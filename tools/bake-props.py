"""Shrinks NVIDIA SimReady objects into two small files the game can load.

    pip install usd-core numpy scipy pillow meshoptimizer xatlas
    python tools/bake-props.py            # downloads to .cache/simready, writes public/data

Each object is cut down to a few hundred triangles, given a fresh unwrap, and its real colour
textures are baked on to one 256 px tile of a shared 3840 px picture. Sizes are NVIDIA's.
"""
import base64, glob, gzip, hashlib, json, os, re, subprocess, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import meshoptimizer, numpy as np, xatlas
from PIL import Image
from pxr import Usd, UsdGeom, UsdShade
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, cKDTree

Image.MAX_IMAGE_PIXELS = None
REPO = 'https://huggingface.co/datasets/nvidia/simready-assets/resolve/main/'
API = 'https://huggingface.co/api/datasets/nvidia/simready-assets/tree/main/'
CACHE = sys.argv[1] if len(sys.argv) > 1 else '.cache/simready'
TILE, SIDE, SAMPLES = 256, 15, 700_000

# key: (object, triangles)
PICKS = {
    'marble': ('toy_marble_a01', 180), 'battery': ('power_battery_9v_a01', 240), 'spark': ('engineComponent_spark_plug_b01', 320),
    'matches': ('misc_matchBox_paper_a01', 120), 'strawberry': ('food_produce_strawberry', 300), 'rubik': ('toys_rubiksCube_a01', 420),
    'gear': ('hardware_gear_medium_a02', 420), 'baseball': ('misc_ball_baseball_a01', 260), 'cassette': ('misc_cassette_audioRed_a01', 260),
    'keys': ('misc_keyBunch_modern_a01', 1400), 'donut': ('food_prepared_donut', 420), 'cake': ('food_prepared_cake', 260), 'croissant': ('grocery_bakery_croissant_a01', 320),
    'banana': ('food_banana_a01', 260), 'can': ('food_beverage_can_b01', 340), 'soup': ('food_can_tomatoSoup_a01', 260), 'coffee': ('food_beverage_coffeeCup_a01', 300),
    'alarm': ('measurement_clock_alarm_a01', 560), 'mustard': ('food_bottle_mustard_a01', 320), 'beer': ('food_beverage_beerBottle_a01', 320),
    'crackers': ('food_box_cracker_a01', 100), 'jensen': ('decor_figure_jensenVintage_a01', 700), 'frog': ('decor_figure_frogBronze_a01', 1100), 'lion': ('decor_figure_lionBronze_a01', 700),
    'drill': ('powerTool_drill', 520), 'spray': ('cleaning_spray', 380), 'book': ('decor_book_b02', 120), 'phone': ('appliance_phone_wallOld_a01', 900), 'clogs': ('clogs_hospital', 1100),
    'trout': ('food_fish_rainbowTrout_a01', 420), 'hardhat': ('ppe_helmet_hardHat_a01', 420), 'cooker': ('appliance_riceCooker_traditional_b01', 520), 'radio': ('appliance_radio_old_a01', 600),
    'fan': ('appliance_fan_vintage_a01', 1600), 'extinguisher': ('fireExtinguisher_abc', 420), 'sledge': ('handTool_hammer_sledge', 260), 'garbage': ('cleaning_garbageBag', 420), 'duffel': ('personal_duffelBag_a01', 520),
    'tire': ('wheelAssembly_tire', 520), 'wetfloor': ('sign_wetFloor', 220), 'cone': ('construction_trafficCone_29inch_a01', 300), 'toilet': ('sanitary_toilet_wallMounted_a01', 700), 'guitar': ('decor_guitar_a01', 560),
    'tricycle': ('vehicle_tricycle_red_a01', 1800), 'barrel': ('warehouse_barrel_plastic_a01', 320), 'greenbin': ('trashCan_wheeled_green', 480), 'v12': ('engineAssembly_v12_engine_a01', 3000), 'tv': ('appliance_tvCabinet_vintage_a01', 800),
    'cooler': ('water_cooler', 500), 'wheelbarrow': ('construction_wheelbarrow_metal_a01', 900), 'oven': ('appliance_oven_stove_combo_a01', 800), 'wheelchair': ('wheelChair_c01', 2000), 'compressor': ('equipment_airCompressor', 1200),
    'pallet': ('pallet_assembly_a02', 900), 'bicycle': ('vehicle_bicycle_pink', 2400), 'vending': ('machine_vending_snacksDrinks', 900), 'scooter': ('vehicle_scooter_white_a01', 2000), 'bed': ('bed_hospital_standard_a02', 1900),
    'surgeon': ('robot_surgical_c01', 1700), 'scaffold': ('scaffold_rolling_steel', 1100), 'forklift': ('vehicle_forklift_orange', 1900), 'chassis': ('carFrame_car_frame_assembled_a01', 2400),
    'egg': ('food_egg_chicken_a01', 180),
    'cupcake': ('food_prepared_cupcake_a01', 420),
    'golf': ('misc_golfBall_a01', 220),
    'apple': ('food_produce_apple_redDelicous_a01', 260),
    'cola': ('food_beverage_can_h01', 300),
    'seltzer': ('food_beverage_can_k01', 300),
    'wine': ('grocery_wine_whiteBottle_a01', 320),
    'bubbly': ('food_beverage_champagneBottle_a01', 320),
    'hotdog': ('food_prepared_hotDog_a01', 380),
    'slipper': ('misc_slipper_red_a01', 360),
    'slipper2': ('misc_slipper_yellow_a01', 360),
    'squash': ('food_produce_squash_a01', 360),
    'dragonfruit': ('food_produce_dragonFruit_a01', 480),
    'orchid': ('decor_plant_pottedOrchid_a01', 1700),
    'potted': ('decor_plant_potted_g01', 1500),
    'pachira': ('decor_plant_pottedPachiraAquatica_a01', 1300),
    'shopper': ('misc_bag_shoppingPlastic_a01', 600),
    'paperbag': ('paperbag_a01', 320),
    'oranges': ('misc_box_oranges_a01', 320),
    'bluebin': ('trashCan_domed_blue_b01', 420),
    'hexbin': ('cleaning_trashCan_hexagonal_a01', 300),
    'case': ('case_a01', 360),
    'bench': ('furniture_bench_woodenSmall_a01', 280),
    'dumpster': ('tiltTruck_red_a04', 700),
    'bolt': ('hardware_bolt_m20_loose_a01', 600),
    'block': ('primitives_block_red_a01', 60),
    'waffle': ('food_prepared_waffle_a01', 380),
    'avocado': ('food_produce_avocado_b01', 240),
    'bagel': ('food_prepared_bagel_b01', 340),
    'corn': ('food_produce_corn_a01', 360),
    'broccoli': ('food_produce_broccoli_b01', 480),
    'orange': ('food_produce_orange_a01', 220),
    'carrot': ('food_produce_carrot_f01', 260),
    'mushroom': ('food_produce_mushroom_a01', 300),
    'lemon': ('food_produce_lemon_a00', 220),
    'chips': ('food_processed_chips_a01', 300),
    'cereal': ('food_processed_boxedCereal_d01', 100),
    'milk': ('food_processed_milk_a01', 160),
    'scissors': ('utensils_scissors_a01', 360),
    'headphones': ('misc_headphones_a01', 560),
    'paddle': ('misc_toy_pongPaddle_bat_a01', 300),
    'parcel': ('misc_box_delivered_e01', 120),
    'chair': ('furniture_chair_wooden_old_a01', 900),
    'sofa': ('sofa_visitor_a01', 700),
    'stool': ('furniture_highstool_a01', 480),
    'fridge': ('appliance_refrigerator_a01', 500),
    'bigplant': ('decor_plant_big_potted_c01', 2200),
    'drum': ('drum_steel_a01', 300),
    'jug': ('drum_plastic_blue_a01', 420),
    'post': ('construction_delineatorPost_chainHook_a01', 280),
    'barrier': ('barrier_wall_plastic_orange_a03', 700),
    'barricade': ('environment_barricade_a01', 360),
    'tank': ('ibcTank_a02', 1300),
    'luggage': ('cart_luggage_platform_a01', 900),
    'conveyor': ('conveyor_belt_a02', 1700),
    'kitchenette': ('facilitySystem_kitchenette_module_a01', 900),
    'lift': ('vehicleSupport_portable_lift_a01', 800),
    'carlift': ('testingTool_wheel_alignment_lift_main_b01', 1600),
    'lathe': ('serviceTool_brake_lathe_a01', 1500),
    'toolbox': ('equipment_rolling_tool_cabinet_a01', 900),
    'forklift2': ('vehicle_forklift_blue_a01', 1900),
    'forklift3': ('vehicle_forklift_red_b01', 1900),
    'rack': ('rack_large_empty_a01', 1100),
    'ladder': ('ladder_rolling_yellow_a02', 1100),
    'basket': ('crate_violet_a01', 1400),
    'danger': ('signage_danger_highVoltage_a01', 60),
    'handtruck': ('handTruck_convertible_steel_red_a01', 1000),
    'bucket': ('cleaning_bucket_painted_a01', 320),
    # Everyday things NVIDIA does not have, from Objaverse (each one's author is in public/credits.html) and Microsoft Rocketbox
    'compact': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'turn': 180, 'calm': 0.45, 'only': '^Compact|^Wheel_C', 'long': 3.9, 'align': 1}),
    'coupe': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'turn': 180, 'calm': 0.45, 'only': '^Coupe|^Wheel_F', 'long': 4.5, 'align': 1}),
    'hatch': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'calm': 0.45, 'only': '^Hatchback|^Wheel_B', 'long': 4.2, 'align': 1}),
    'minivan': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'calm': 0.45, 'only': '^minivan|^Wheel_D', 'long': 4.9, 'align': 1}),
    'offroad': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'only': '^Offroad|^Wheel_G', 'long': 4.4, 'align': 1}),
    'pickup': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'calm': 0.45, 'only': r'^Pickup|^Wheel_E\S* Wheel_3', 'long': 5.3, 'align': 1}),
    'sedan': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'calm': 0.45, 'only': r'^Sedan|^Wheel_A\S* Wheel_4', 'long': 4.6, 'align': 1}),
    'suv': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'only': r'^SUV|^Wheel_E\S* (Wheel_6|Body_7)', 'long': 5.0, 'align': 1}),
    'wagon': ('20f9af9b8a404d5cb022ac6fe87f21f5', 1500, {'calm': 0.45, 'only': r'^Wagon|^Wheel_A\S* Wheel_7', 'long': 4.8, 'align': 1}),
    'police': ('9f30d360cee343efb5a441978ddb57bd', 1900, {'long': 5.4, 'align': 1}),
    'citybus': ('dd99ebfc07e54d4fa674fd07b4bbef92', 1500, {'long': 12.2, 'align': 1}),
    'school': ('21b7e85f54024a6888bb168f21bbb2e1', 2600, {'turn': 180, 'long': 10.5, 'align': 1}),
    'ambulance': ('1061168f9ec345db81cffb81c17f3649', 1700, {'long': 6.6, 'align': 1, 'skip': 'BASE'}),
    'taxi': ('d4c035d5857f4b49baf2ee27f7051a16', 2200, {'turn': 180, 'calm': 0.45, 'long': 5.4, 'align': 1}),
    'smaland': ('000b76f2b03e44e8ab44e1a1614be0f4', 1700, {'turn': 180, 'long': 4.8, 'align': 1}),
    'decker': ('2f2a6a6f30f64fc38fca1c662903b591', 1600, {'long': 11, 'align': 1}),
    'icecream': ('57ba94f1def5409d8588a15d497e1368', 2200, {'long': 6.2, 'align': 1}),
    'food': ('ea0bfe0e409843c887dbf9f7a0634bfb', 2000, {'turn': 180, 'long': 6.6, 'align': 1}),
    'stall': ('6bb15dc7056241bfac6ee747fc866e45', 2200, {'long': 3.2, 'align': 1}),
    'golfcart': ('5fd13a5303af4f3bbbba993dad35f788', 1500, {'turn': 180, 'long': 2.5, 'align': 1}),
    'parkbench': ('2ee2bc87756d4bf0932d83ab860ddb8f', 700, {'long': 1.8, 'align': 1}),
    'balloon': ('a0fe31afa2274bd78a13bbbf06f30aaa', 900, {'tall': 22, 'skip': 'Icosphere'}),
    'crane': ('49851dc7a51b43bda6aea06856c26a85', 1500, {'tall': 42}),
    'newsbox': ('e4dd34bb4e384dee82d80889fa3742b9', 400, {'tall': 1.2}),
    'tennis': ('edc344dcc65440ea97b5eae84f1957a4', 200, {'long': 0.067}),
    'cap': ('3199fc3d6aa745fdbbdb153a4bddc903', 300, {'long': 0.03, 'flat': 1}),
    'cherry': ('8e076ba031bb4969930dc8e49d35668d', 340, {'tall': 0.055}),
    'acorn': ('94bf085f6b5344afb18e45eb8fca5e85', 320, {'tall': 0.028}),
    'hydrant': ('d012d05e8bca49928a2944e043d93fb7', 700, {'tall': 0.8}),
    'lamp': ('f65611997883426bb7c56336b8fd4c36', 700, {'tall': 4.2}),
    'mailbox': ('5e502c286bac462cbe2f8b37c351c1dc', 800, {'tall': 1.35}),
    'meter': ('d039718acc6842cc9ae40de0740716b4', 500, {'tall': 1.45}),
    'stop': ('1c5c3ebc16d5492a86296001de744791', 300, {'turn': 90, 'tall': 2.7}),
    'signal': ('30f361478c8143fbb463dcf9b2a0cb61', 700, {'tall': 4}),
    'heli': ('91366449ce6842f784748a914e29d641', 2400, {'long': 13, 'align': 1}),
    'teddy': ('1b99b250bced4666b709b6d911f1f152', 600, {'tall': 0.36}),
    'football': ('77e549b22dee48b3b7a5841e88ffbc67', 320, {'long': 0.28, 'align': 1}),
    'pizza': ('2ee2003561cd42789f6346ed1b65b2ef', 300, {'long': 0.3}),
    'pigeon': ('e3ee02557a7d43a59ac030f5292aa2d3', 700, {'long': 0.33, 'align': 1}),
    'squirrel': ('663b8b4d986844d388c680becbfd1f42', 700, {'turn': 180, 'long': 0.28, 'align': 1}),
    'rat': ('2943470a34b049a78e05898a920c1dd2', 700, {'turn': 180, 'long': 0.38, 'align': 1, 'skip': 'Icosphere'}),
    'cat': ('a503ae2a7bdd43ada7f3bea3ae0a523f', 900, {'long': 0.62, 'align': 1}),
    'crab': ('fdebdabc9fa24f518d19d1240ccba7a0', 800, {'long': 0.22}),
    'p1': ('Assets/Avatars/Adults/Female_Adult_01/Export/Female_Adult_01.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx', 'at': 0.22}),
    'p2': ('Assets/Avatars/Adults/Female_Adult_03/Export/Female_Adult_03.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx', 'at': 0.47}),
    'p3': ('Assets/Avatars/Adults/Female_Adult_12/Export/Female_Adult_12.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx', 'at': 0.72}),
    'p4': ('Assets/Avatars/Adults/Male_Adult_06/Export/Male_Adult_06.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.95}),
    'p5': ('Assets/Avatars/Adults/Male_Adult_10/Export/Male_Adult_10.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.22}),
    'p6': ('Assets/Avatars/Adults/Male_Adult_18/Export/Male_Adult_18.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.47}),
    'p7': ('Assets/Avatars/Adults/Male_Adult_13/Export/Male_Adult_13.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.72}),
    'staffer': ('Assets/Avatars/Professions/Business_Female_01/Export/Business_Female_01.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx', 'at': 0.95}),
    'lobbyist': ('Assets/Avatars/Professions/Business_Male_01/Export/Business_Male_01.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.22}),
    'jogger': ('Assets/Avatars/Professions/Sports_Female_02/Export/Sports_Female_02.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx', 'at': 0.47}),
    'runner': ('Assets/Avatars/Professions/Sports_Male_04/Export/Sports_Male_04.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.72}),
    'courier': ('Assets/Avatars/Professions/Delivery_Male_01/Export/Delivery_Male_01.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.95}),
    'builder': ('Assets/Avatars/Professions/Construction_Male_01/Export/Construction_Male_01.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx', 'at': 0.22}),
    'nurse': ('Assets/Avatars/Professions/Medical_Female_01/Export/Medical_Female_01.fbx', 1300, {'turn': 90, 'walk': 'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx', 'at': 0.47}),
    'beagle': ('Assets/Animals/Dog_Beagle_01/Export/Dog_Beagle_01.fbx', 900, {'turn': 90, 'long': 0.75}),
    'shepherd': ('Assets/Animals/Dog_GermanShepard_01/Export/Dog_GermanShepard_01.fbx', 1000, {'turn': 90, 'long': 1.1}),
    'sparrow': ('Assets/Animals/Bird_Sparrow_01/Export/Bird_Sparrow_01.fbx', 400, {'turn': 90, 'long': 0.16}),
    'mallard': ('Assets/Animals/Bird_Duck_Male_01/Export/Bird_Duck_Male_01.fbx', 600, {'turn': 90, 'long': 0.55}),
    'goose': ('Assets/Animals/Bird_Goose_Grey_01/Export/Bird_Goose_Grey_01.fbx', 700, {'turn': 90, 'long': 0.8}),
    'sealion': ('0525b008eea34f7a895a9d20cb7dd59c', 900, {'long': 2.1, 'align': 1}),
    'seagull': ('dd79fddb754f47caa3145e7d184e3e58', 700, {'long': 0.5, 'align': 1}),
    'surfboard': ('91185ba35ece4a3792bbda7a205c830a', 300, {'tall': 2.3}),
    'sailboat': ('76d0b1e24be14d2f9a524bfce3001aeb', 900, {'tall': 15}),
    'yacht': ('0dd451f295d049cea20c17d3ffa87ee3', 1800, {'long': 34, 'align': 1}),
    'sourdough': ('f95a2e18d8454902a779360306d680c5', 300, {'long': 0.26}),
    'dimsum': ('3e1a010fca414a599b53affa93cf088c', 700, {'long': 0.24}),
    'skateboard': ('0f7b8ea366654674b217a743959798e7', 600, {'long': 0.82, 'align': 1}),
    'escooter': ('9479a6d3f1474971afde26b33fe96c55', 1100, {'tall': 1.2}),
    'guardian': ('b55b0da1aec44a9e98731ca599c1edc4', 1000, {'tall': 1.7}),
    'lantern': ('0fc4dbf7122141828c16bae9025ce47c', 500, {'tall': 1.1}),
    'vwbus': ('4e19f98e9e804a309ddd81e8b235ab88', 1800, {'long': 4.5, 'align': 1, 'skip': 'Ground'}),
    'beetle': ('f680ad7e98e445eaafed1a70f2c53911', 1700, {'long': 4.1, 'align': 1}),
    'avocado': ('fbc9211966e548f6a7c62025d559d89b', 260, {'long': 0.11}),
    'burrito': ('e6a3647022fd4907b7d2364112d8188c', 260, {'tall': 0.19}),
    'vinyl': ('dd27284e8c1a4622b3a0433c7cc8ee72', 240, {'long': 0.3}),
    'jukebox': ('127cd1a00ca143af9db9cf4e58ddd956', 900, {'tall': 1.6}),
    'robot': ('4aef60939c3743cdbaece6b1e5bda21a', 900, {'tall': 1.2}),
    'fishboat': ('8a22e9c369d64a329c67e9a355064b2c', 1500, {'long': 11, 'align': 1}),
    'rowboat': ('f4b38ccf5ffb46018aa7931c0e106654', 700, {'long': 3.8, 'align': 1}),
    'clam': ('738c0d4bbe754752817ef02626f95812', 500, {'long': 0.16}),
    'artlion': ('65fe1034b180420bbf2eb00e87092ad5', 1100, {'tall': 2.1}),
}
assert len(PICKS) <= SIDE * SIDE


def names():
    out, url = [], API[:-1] + '?limit=1000'
    while url:
        with urllib.request.urlopen(url) as r:
            out += [x['path'] for x in json.load(r) if x['type'] == 'directory']
            m = re.search(r'<([^>]+)>;\s*rel="next"', r.headers.get('Link') or '')
            url = m and m.group(1)
    return out


def download(a):
    keep = lambda p: not re.search(r'source_assets|/\.|_nor\.|_orm\.|runnables|instances_|\.mdl$', p, re.I) and re.search(r'\.(usd[acz]?|png|jpe?g)$', p, re.I)
    with urllib.request.urlopen(f'{API}{a}?recursive=true') as r:
        files = [(x['path'], x['size']) for x in json.load(r) if x['type'] == 'file' and keep(x['path'])]
    for p, size in files:
        f = f'{CACHE}/{p}'
        if not (os.path.exists(f) and os.path.getsize(f) == size):
            os.makedirs(os.path.dirname(f), exist_ok=True)
            subprocess.run(['curl', '-sSfL', '--retry', '4', '-m', '600', '-o', f, REPO + p], check=True)
    return a


pics = {}
def picture(path):
    if path not in pics:
        im = Image.open(path)
        if max(im.size) > 1024: im = im.resize((1024 * im.width // max(im.size), 1024 * im.height // max(im.size)), Image.BOX) if im.mode != 'P' else im.convert('RGBA').resize((1024, 1024), Image.BOX)
        pics[path] = np.asarray(im.convert('RGBA'), np.float32) / 255
    return pics[path]


def surface(prim, folder):
    """The colour picture (or flat colour) of a material, how its uv is scaled, and any tint over it."""
    tint, col, tex, scale = np.ones(3, np.float32), np.array([.7, .7, .7], np.float32), None, (1, 1)
    mat = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()[0] if prim else None
    if not mat: return col, tex, scale, tint
    for p in Usd.PrimRange(mat.GetPrim(), Usd.TraverseInstanceProxies()):
        if not p.IsA(UsdShade.Shader): continue
        v = {i.GetBaseName(): i.Get() for i in UsdShade.Shader(p).GetInputs()}
        if v.get('diffuse_tint') is not None: tint = np.array(v['diffuse_tint'], np.float32) ** (1 / 2.2)
        if v.get('texture_scale'): scale = tuple(v['texture_scale'])
        for k in ('diffuse_texture', 'file'):
            f = v.get(k); f = f and (f.resolvedPath or ('<UDIM>' in f.path and f'{folder}/Textures/' + f.path.split('/')[-1]))
            if f and (k == 'diffuse_texture' or re.search(r'_(alb\w*|bc|basecolou?r|diff\w*|d|col\w*)\.', f.replace('.<UDIM>', ''), re.I)): tex = f
        for k in ('diffuse_color_constant', 'diffuseColor', 'glass_color'):
            if v.get(k) is not None: col = np.array(v[k], np.float32) ** (1 / 2.2)
    return col, tex, scale, tint


ROCKET = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/'
OBJAVERSE = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/'


def grab(url, f):
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f), exist_ok=True); subprocess.run(['curl', '-sSfL', '--retry', '4', '-m', '600', '-o', f + '.part', url], check=True); os.rename(f + '.part', f)
    return f


def fetch(a, o):
    """Models from elsewhere: a Rocketbox path, or an Objaverse id."""
    if a.startswith('Assets/'):
        f = grab(ROCKET + a, f'{CACHE}/rocketbox/{a}'); folder = os.path.dirname(os.path.dirname(a)) + '/Textures/'
        for t in {t.decode() for t in re.findall(rb'[\w-]+_colou?r[\w-]*\.tga', open(f, 'rb').read())}: # the file names its pictures
            try: grab(ROCKET + folder + t, f'{CACHE}/rocketbox/{folder}{t}')
            except subprocess.CalledProcessError: pass
        if 'walk' in o: grab(ROCKET + o['walk'], f'{CACHE}/rocketbox/' + o['walk'])
        return f
    paths = grab(OBJAVERSE + 'object-paths.json.gz', f'{CACHE}/objaverse/object-paths.json.gz')
    if a not in fetch.paths: fetch.paths.update(json.load(gzip.open(paths)))
    return grab(OBJAVERSE + fetch.paths[a], f'{CACHE}/objaverse/{a}.glb')
fetch.paths = {}


def load_blender(a, o):
    f = fetch(a, o); tag = hashlib.md5((a + json.dumps({k: v for k, v in o.items() if k in ('only', 'skip', 'walk', 'at')}, sort_keys=True)).encode()).hexdigest()[:16]; out = f'{CACHE}/blend/{tag}.npz'
    if not os.path.exists(out):
        os.makedirs(os.path.dirname(out), exist_ok=True); q = {k: o[k] for k in ('only', 'skip', 'at') if k in o}
        if 'walk' in o: q['walk'] = f'{CACHE}/rocketbox/' + o['walk']
        subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'from-blender.py'), f, out, json.dumps(q)], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    d = np.load(out); V = d['V'][:, [0, 2, 1]] * [1, 1, -1]; T = d['T']; used = np.unique(T); P = V[used]
    if o.get('align'): # turn it so its length runs along x
        best = min(np.linspace(0, np.pi, 180, False), key=lambda r: np.ptp(P[:, 0] * np.cos(r) + P[:, 2] * np.sin(r)) * np.ptp(P[:, 2] * np.cos(r) - P[:, 0] * np.sin(r)))
        spin = lambda r, V=V: V @ np.array([[np.cos(r), 0, -np.sin(r)], [0, 1, 0], [np.sin(r), 0, np.cos(r)]])
        V = spin(best)
        if np.ptp(V[used, 0]) < np.ptp(V[used, 2]): V = spin(best + np.pi / 2)
    r = np.radians(o.get('turn', 0)); V = V @ np.array([[np.cos(r), 0, -np.sin(r)], [0, 1, 0], [np.sin(r), 0, np.cos(r)]])
    ext = np.ptp(V[used], axis=0); k = o['tall'] / ext[1] if 'tall' in o else o['long'] / max(ext[0], ext[2]) if 'long' in o else 1
    return V * k, T, d['U'], d['F'], [(np.array(t, np.float32) ** (1 / 2.2), str(f) or None, (1, 1), np.array(t, np.float32) ** (1 / 2.2) if f else np.ones(3, np.float32)) for f, t in zip(d['files'], d['tints'])]


def load(a, o):
    if o: return load_blender(a, o)
    root = [f for f in glob.glob(f'{CACHE}/{a}/simready_usd/*.usd*')][0]
    st = Usd.Stage.Open(root)
    unit, zup = UsdGeom.GetStageMetersPerUnit(st), UsdGeom.GetStageUpAxis(st) == 'Z'
    xf, V, T, U, F, mats = UsdGeom.XformCache(), [], [], [], [], []
    base = 0
    for p in st.Traverse(Usd.TraverseInstanceProxies()):
        if not p.IsA(UsdGeom.Mesh): continue
        im = UsdGeom.Imageable(p)
        if im.ComputeVisibility() == 'invisible' or im.ComputePurpose() in ('guide', 'proxy') or re.search('collision|collider', str(p.GetPath()), re.I): continue
        m = UsdGeom.Mesh(p)
        pts, cnt, idx = m.GetPointsAttr().Get(), m.GetFaceVertexCountsAttr().Get(), m.GetFaceVertexIndicesAttr().Get()
        if not pts or not cnt: continue
        pts, cnt, idx = np.array(pts, float), np.array(cnt), np.array(idx)
        M = np.array(xf.GetLocalToWorldTransform(p)); pts = (np.c_[pts, np.ones(len(pts))] @ M)[:, :3] * unit
        if zup: pts = pts[:, [0, 2, 1]] * [1, 1, -1]
        start = np.r_[0, np.cumsum(cnt)[:-1]]
        tri = np.concatenate([np.c_[start[cnt > k + 1], start[cnt > k + 1] + k, start[cnt > k + 1] + k + 1] for k in range(1, cnt.max() - 1)])
        face = np.concatenate([np.nonzero(cnt > k + 1)[0] for k in range(1, cnt.max() - 1)])
        pv = next((q for q in UsdGeom.PrimvarsAPI(p).GetPrimvars() if q.GetTypeName().role == 'TextureCoordinate' or q.GetPrimvarName() in ('st', 'UVMap', 'st0', 'map1')), None)
        uv = np.zeros((len(idx), 2))
        if pv:
            f = np.array(pv.ComputeFlattened())
            if len(f) == len(idx): uv = f
            elif len(f) == len(pts): uv = f[idx]
        which = np.full(len(cnt), len(mats)); mats.append(surface(p, os.path.dirname(root)))
        for s in UsdShade.MaterialBindingAPI(p).GetMaterialBindSubsets():
            which[np.array(s.GetIndicesAttr().Get())] = len(mats); mats.append(surface(s.GetPrim(), os.path.dirname(root)))
        V.append(pts); T.append(idx[tri] + base); U.append(uv[tri]); F.append(which[face]); base += len(pts)
    return np.concatenate(V), np.concatenate(T), np.concatenate(U), np.concatenate(F), mats


def outside(P, probe, big, N=None):
    """Which probe points can be seen from outside: a rough depth picture from 90 sides. With N (which way each faces), says instead which are only ever seen from behind: panels made back to front."""
    seen, front, behind, n, mid = np.zeros(len(probe), bool), np.zeros(len(probe)), np.zeros(len(probe)), 110, (P.min(0) + P.max(0)) / 2
    for i in range(90):
        y = 1 - 2 * (i + .5) / 90; r = np.sqrt(1 - y * y); d = np.array([r * np.cos(i * 2.39996), y, r * np.sin(i * 2.39996)])
        u = np.cross(d, [0, 1, 0] if abs(y) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(d, u); R = np.linalg.norm(P.max(0) - P.min(0)) / 2 * 1.02
        cell = lambda Q: (((Q - mid) @ u / R + 1) * n / 2).astype(int).clip(0, n - 1) * n + (((Q - mid) @ w / R + 1) * n / 2).astype(int).clip(0, n - 1)
        z = np.full(n * n, -1e9); np.maximum.at(z, cell(P), P @ d); now = probe @ d > z[cell(probe)] - big * .018; seen |= now
        if N is not None: q = N @ d; front += now & (q > .25); behind += now & (q < -.25)
    return seen if N is None else (behind > 2) & (front < behind * .1)


def simplify(v, t, target):
    """Fewer triangles, part by part. Joining loose parts together, as a whole-model pass does to reach its number, turns a chest of drawers into shreds. Here a part too small to matter goes,
    a part that will not get simpler becomes the plain box or hull round it, and the same flaw is allowed everywhere: as small a one as fits the number."""
    m = connected_components(coo_matrix((np.ones(len(t) * 2), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), (len(v), len(v))), False)[1][t[:, 0]]; order = np.argsort(m, kind='stable'); parts = []
    for c in np.split(t[order], np.nonzero(np.diff(m[order]))[0] + 1):
        used, q = np.unique(c, return_inverse=True); p = v[used]; q = q.reshape(-1, 3).astype(np.uint32); hull, away = None, 1e9 # away: how far its surface lies inside its hull, on average
        try: hull = ConvexHull(p, qhull_options='QJ')
        except Exception: pass
        if hull is not None and len(hull.equations) < 4000:
            some = q[np.random.default_rng(2).choice(len(q), min(len(q), 1500), False)]; x, y, z = (p[some[:, i]] for i in range(3)); ar = np.linalg.norm(np.cross(y - x, z - x), axis=1) + 1e-20; away = (-((x + y + z) / 3 @ hull.equations[:, :3].T + hull.equations[:, 3]).max(1) * ar).sum() / ar.sum()
        parts.append((p.astype(np.float32), q, np.ptp(p, axis=0), hull, away))
    def at(e):
        V, T, n = [], [], 0
        for p, q, ext, hull, away in parts:
            if np.sort(ext)[1] < e * 1.5 and ext.max() < e * 8: continue
            o = np.zeros(q.size, np.uint32); k = meshoptimizer.simplify(o, q.ravel().copy(), p, target_index_count=3, target_error=e, options=meshoptimizer.SIMPLIFY_ERROR_ABSOLUTE | meshoptimizer.SIMPLIFY_PRUNE); a, b = p, o[:k].reshape(-1, 3)
            if hull is not None and len(b) > 12: # is it just its hull, give or take e? Then that is simpler
                if away < e * .7:
                    f = hull.simplices.copy(); nn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); w = (nn * hull.equations[:, :3]).sum(1) < 0; f[w] = f[w][:, [0, 2, 1]]; u, f = np.unique(f, return_inverse=True); f = f.reshape(-1, 3).astype(np.uint32); hp = p[u]
                    o = np.zeros(f.size, np.uint32); k = meshoptimizer.simplify(o, f.ravel().copy(), hp, target_index_count=3, target_error=e, options=meshoptimizer.SIMPLIFY_ERROR_ABSOLUTE)
                    if 12 <= k < len(b) * 3: a, b = hp, o[:k].reshape(-1, 3)
            if len(b): V.append(a); T.append(b.astype(int) + n); n += len(a)
        if not V: return v, t[:0]
        V, T = np.concatenate(V), np.concatenate(T); _, w = np.unique(np.round(V * 1500).astype(int), axis=0, return_inverse=True); q = w.ravel()[T] # a thin wall ends up with its inside and outside in one place, where they would flicker: keep the one facing out
        T = T[(q[:, 0] != q[:, 1]) & (q[:, 1] != q[:, 2]) & (q[:, 0] != q[:, 2])]; q = np.sort(w.ravel()[T], 1); mid = (V.min(0) + V.max(0)) / 2; n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); o = np.argsort(-(n * (V[T].mean(1) - mid)).sum(1), kind='stable'); return V, T[np.sort(o[np.unique(q[o], axis=0, return_index=True)[1]])]
    lo, hi = 1e-4, .12
    for _ in range(14):
        mid = (lo * hi) ** .5; n = len(at(mid)[1]); lo, hi = (mid, hi) if n > target else (lo, mid)
    V, T = at(hi); assert len(T) < target * 1.3, (len(T), target); print(f'   flaw {hi * 100:.2f}% of its size, {len(parts)} parts', flush=True); used, T = np.unique(T, return_inverse=True); return V[used], T.reshape(-1, 3)


def bake(a, target, o):
    pics.clear()
    V, T, U, F, mats = load(a, o)
    lo, hi = V[T.ravel()].min(0), V[T.ravel()].max(0)
    V = V - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; size = hi - lo; big = size.max()
    # Dense coloured points on the original surface, once panels that face inwards are turned round
    A, B, C = (V[T[:, i]] for i in range(3)); N = np.cross(B - A, C - A); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-20)[:, None]; n = np.linalg.norm(np.cross(B - A, C - A), axis=1); f = np.random.default_rng(3).choice(len(T), 200_000, p=n / n.sum()); w = np.random.default_rng(4).dirichlet((1, 1, 1), len(f))
    back = outside(np.einsum('ij,ijk->ik', w, V[T[f]]), (A + B + C) / 3, big, N); same = np.unique(np.round(V / big * 20000).astype(int), axis=0, return_inverse=True)[1].ravel()[T]
    part = connected_components(coo_matrix((np.ones(len(T) * 2), (np.r_[same[:, 0], same[:, 1]], np.r_[same[:, 1], same[:, 2]])), (same.max() + 1,) * 2), False)[1][same[:, 0]]; back = (np.bincount(part, n * back) > np.bincount(part, n) * .3)[part] # a whole part or none of it: turning single panels tears the mesh
    T[back] = T[back][:, [0, 2, 1]]; U[back] = U[back][:, [0, 2, 1]]
    A, B, C = (V[T[:, i]] for i in range(3)); N = np.cross(B - A, C - A); area = np.linalg.norm(N, axis=1); N /= np.maximum(area, 1e-20)[:, None]
    rng = np.random.default_rng(1); f = rng.choice(len(T), SAMPLES, p=area / area.sum()); r = rng.random((SAMPLES, 2)); r[r.sum(1) > 1] = 1 - r[r.sum(1) > 1]
    w = np.c_[1 - r.sum(1), r]; P = np.einsum('ij,ijk->ik', w, V[T[f]]); uv = np.einsum('ij,ijk->ik', w, U[f]); K = np.ones((SAMPLES, 4), np.float32)
    for i, (col, tex, sc, tint) in enumerate(mats):
        s = F[f] == i
        if not s.any(): continue
        if tex:
            q = uv[s] * sc; tile = 1001 + np.floor(q[:, 0]).astype(int).clip(0, 9) + 10 * np.floor(q[:, 1]).astype(int).clip(0) # one picture may be split over numbered files
            for n in np.unique(tile) if '<UDIM>' in tex else [0]:
                path = tex.replace('<UDIM>', str(n)); h = tile == n if n else np.ones(len(q), bool)
                if not os.path.exists(path): K[np.nonzero(s)[0][h]] = [*col, 1]; continue
                im = picture(path); K[np.nonzero(s)[0][h]] = im[((1 - q[h, 1] % 1) * im.shape[0]).astype(int) % im.shape[0], ((q[h, 0] % 1) * im.shape[1]).astype(int) % im.shape[1]]
        else: K[s, :3] = col
        K[s, :3] *= tint
    if K[:, 3].min() < .3: # hair and glass cards: leave out what is see-through
        n = np.bincount(f, minlength=len(T)); clear = (np.bincount(f, K[:, 3], minlength=len(T)) < .35 * n) & (n > 0); keep = K[:, 3] > .35; T = T[~clear]; back = np.cumsum(~clear) - 1; A, B, C = A[~clear], B[~clear], C[~clear]; keep &= ~clear[f]; P, K, f = P[keep], K[keep], back[f[keep]]; N = N[~clear]
    K = K[:, :3]
    if o.get('calm'): K = K * (1 - o['calm']) + (K @ np.array([.3, .59, .11], np.float32))[:, None] * o['calm'] # quieter paint
    # Drop what is hidden inside, then make do with fewer triangles
    see = outside(P, P, big); hid = ~(outside(P, A * .34 + B * .33 + C * .33, big) | outside(P, A, big) | outside(P, B, big))
    # Skins: the back of a label, the inside of a paper cup. They lie so close under another surface that, once simplified, they would come through it
    some = rng.choice(len(P), min(len(P), 250_000), False); near = cKDTree(P[some]); M = N[f[some]]; rear = outside(P, (A + B + C) / 3, big, N); O = np.where(rear[:, None], -N, N); under = ~hid & (np.linalg.norm(N, axis=1) > .5) & bool(re.search('beerBottle|whiteBottle|coffeeCup|cleaning_spray', a, re.I)) # only simple wrapped things: anything busier would be left in tatters
    for a0, b0, c0 in ((.6, .2, .2), (.2, .6, .2), (.2, .2, .6)):
        j = np.nonzero(under)[0]; x = A[j] * a0 + B[j] * b0 + C[j] * c0
        for at in range(0, len(j), 100_000):
            J, X = j[at:at + 100_000], x[at:at + 100_000]; _, k = near.query(X, k=40, distance_upper_bound=big * .02); miss = k == len(some); k[miss] = 0; d = P[some][k] - X[:, None]; up = (d * O[J][:, None]).sum(2); side = np.linalg.norm(d - up[..., None] * O[J][:, None], axis=2)
            under[J] = (~miss & (up > big * 2e-4) & (side < big * .006) & (np.abs((M[k] * O[J][:, None]).sum(2)) > .8)).any(1)
    hid |= under; see &= ~under[f]; print(f'   {under.sum()} of {len(under)} triangles are hidden skins', flush=True); T = T[~hid]; P, K, f = P[see], K[see], f[see]
    _, first, inv = np.unique(np.round(V / big * 20000).astype(int), axis=0, return_index=True, return_inverse=True); v = V[first]; t = inv.ravel()[T]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    v, t = simplify(v / big, t, target); v = v * big
    ok = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-9 * big * big; t = t[ok]
    # Normals: the original's, averaged near each corner but only over faces turned the same way
    FN = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); FN /= np.linalg.norm(FN, axis=1)[:, None]
    # New unwrap into one tile
    at = xatlas.Atlas(); at.add_mesh(v.astype(np.float32), t.astype(np.uint32)); co, po = xatlas.ChartOptions(), xatlas.PackOptions()
    co.max_cost = 6.; po.resolution = TILE; po.padding = 2; po.bilinear = True; po.create_image = False; at.generate(co, po)
    vm, ti, tuv = at[0]
    tuv = tuv * [at.width, at.height] / max(at.width, at.height); v = v[vm]; t = ti.astype(int)
    # Colour each texel from the nearest original points that face the same way
    P, K, f = np.r_[P, P], np.r_[K, K], np.r_[f, f]; flip = np.r_[np.ones(len(P) // 2), -np.ones(len(P) // 2)][:, None]; tree = cKDTree(np.c_[P / big, N[f] * flip * .06]); tile, have = np.zeros((TILE, TILE, 3), np.float32), np.zeros((TILE, TILE), bool); px = tuv * (TILE - 3) + 1.5; at_px, pos, nor = [], [], []
    for k, (a0, b0, c0) in enumerate(t):
        q = px[[a0, b0, c0]]; x0, y0 = np.floor(q.min(0) - 1).astype(int).clip(0); x1, y1 = np.ceil(q.max(0) + 1).astype(int).clip(0, TILE - 1)
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(d) < 1e-9: continue
        dx, dy = X + .5 - q[0, 0], Y + .5 - q[0, 1]; b = (dx * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * dy) / d; c = ((q[1, 0] - q[0, 0]) * dy - dx * (q[1, 1] - q[0, 1])) / d
        e = 1.2 / max(1, np.sqrt(abs(d))); s = (b > -e) & (c > -e) & (b + c < 1 + e); b, c = b[s][:, None].clip(0, 1), c[s][:, None].clip(0, 1)
        n = np.cross(v[b0] - v[a0], v[c0] - v[a0]); n = n / (np.linalg.norm(n) + 1e-20)
        at_px.append(np.c_[Y[s], X[s]]); pos.append(v[a0] * (1 - b - c) + v[b0] * b + v[c0] * c); nor.append(np.repeat(n[None], len(b), 0))
    at_px, pos, nor = map(np.concatenate, (at_px, pos, nor)); _, near = tree.query(np.c_[pos / big, nor * .06], k=100); out = ((P[near] - pos[:, None]) * nor[:, None]).sum(2); near = np.take_along_axis(near, np.argsort(np.where(out > out.max(1, keepdims=True) - big * .0012, np.arange(100), 999), 1)[:, :9], 1) # the outermost layer: a label, not the tin under it
    top = out.max(1, keepdims=True) - big * .0012; W = (((P[near] - pos[:, None]) * nor[:, None]).sum(2) >= top)[..., None] + 1e-6; tile[at_px[:, 0], at_px[:, 1]] = (K[near] * W).sum(1) / W.sum(1); have[at_px[:, 0], at_px[:, 1]] = True
    for _ in range(4): # bleed past the seams
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): s = np.roll(have, d, (0, 1)) & ~have; tile[s] = np.roll(tile, d, (0, 1))[s]; have |= s
    tile[~have] = tile[have].mean(0)
    n = np.zeros_like(v); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for i in range(3): np.add.at(n, t[:, i], fn)
    n /= np.linalg.norm(n, axis=1)[:, None] + 1e-20
    return v, n, px / TILE, t, tile, size


def baked(a, target, o): # keeps finished objects, so adding one is quick. Delete the cache after changing bake()
    f = f"{CACHE}/{re.sub(chr(92) + 'W+', '-', a)}-{target}{hashlib.md5(json.dumps(o, sort_keys=True).encode()).hexdigest()[:8] if o else ''}.npz"
    if not os.path.exists(f): np.savez_compressed(f, *bake(a, target, o))
    return list(np.load(f).values())


def main():
    every, OTHER = None, {k for k, v in PICKS.items() if len(v) > 2}
    for k in OTHER: fetch(PICKS[k][0], PICKS[k][2])
    for k, (a, n, *_) in list(PICKS.items()):
        if k in OTHER: continue
        if not re.search(r'_[a-z]\d+$', a):
            every = every or names(); PICKS[k] = (a if a in every else sorted(x for x in every if re.fullmatch(re.escape(a) + r'_[a-z]\d+', x))[0], n)
    with ThreadPoolExecutor(6) as ex: list(ex.map(download, [v[0] for k, v in PICKS.items() if k not in OTHER]))
    atlas, blob, items = np.zeros((TILE * SIDE, TILE * SIDE, 3), np.float32), b'', []
    pool = ProcessPoolExecutor(4, max_tasks_per_child=4); done = pool.map(baked, *zip(*[(v + ({},))[:3] for v in PICKS.values()]))
    for i, ((k, (a, n)), (v, nor, uv, t, tile, size)) in enumerate(zip([(k, v[:2]) for k, v in PICKS.items()], done)):
        r, c = divmod(i, SIDE); atlas[r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = tile
        q = np.maximum(size, 1e-6); u = (uv + [c, r]) / SIDE
        items.append({'key': k, 'asset': a, 'size': [round(float(x), 4) for x in size], 'at': len(blob), 'v': len(v), 't': len(t)})
        blob += np.round((v / q + [.5, 0, .5]).clip(0, 1) * 65535).astype('<u2').tobytes() + np.round(u * 65535).astype('<u2').tobytes() + t.astype('<u2').tobytes() + np.round(nor * 127).astype('i1').tobytes(); blob += b'\0' * (-len(blob) % 2)
        print(f'{k:13}{a:48}{len(t):5} tris  ' + ' x '.join(f'{x:.2f}' for x in size), flush=True)
    Image.fromarray((atlas.clip(0, 1) * 255).astype(np.uint8)).save('src/media/props.webp', quality=88, method=6)
    json.dump({'base64': base64.b64encode(blob).decode()}, open('data/shapes.json', 'w')); json.dump(items, open('data/props.json', 'w'), separators=(',', ':'))
    print(len(blob) // 1024, 'KB shapes', os.path.getsize('src/media/props.webp') // 1024, 'KB picture')


if __name__ == '__main__': main()
