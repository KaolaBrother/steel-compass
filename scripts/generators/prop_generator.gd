extends Node

class_name PropGenerator

# 道具类型枚举
enum PropType {STAR, GRENADE, TANK, HELMET, SHOVEL, CLOCK}

# 道具颜色
const PROP_COLORS = {
	PropType.STAR: Color(1.0, 1.0, 0.0),      # 黄色
	PropType.GRENADE: Color(1.0, 0.0, 0.0),   # 红色
	PropType.TANK: Color(0.0, 1.0, 0.0),      # 绿色
	PropType.HELMET: Color(0.5, 0.5, 1.0),    # 浅蓝色
	PropType.SHOVEL: Color(0.6, 0.4, 0.2),    # 棕色
	PropType.CLOCK: Color(1.0, 1.0, 1.0)      # 白色
}

# 道具效果
const PROP_EFFECTS = {
	PropType.STAR: "upgrade_tank",
	PropType.GRENADE: "destroy_all_enemies",
	PropType.TANK: "extra_life",
	PropType.HELMET: "invincibility",
	PropType.SHOVEL: "fortify_base",
	PropType.CLOCK: "freeze_enemies"
}

# 生成道具
static func generate_prop(prop_type: int) -> Area3D:
	var prop = Area3D.new()
	prop.name = "Prop"
	
	# 添加碰撞形状
	var collision_shape = CollisionShape3D.new()
	var box_shape = BoxShape3D.new()
	box_shape.size = Vector3(1.0, 0.5, 1.0)
	collision_shape.shape = box_shape
	prop.add_child(collision_shape)
	
	# 创建道具视觉模型
	var prop_model = _create_prop_model(prop_type)
	prop.add_child(prop_model)
	
	# 设置道具属性
	_setup_prop_properties(prop, prop_type)
	
	# 添加旋转动画
	var animation_player = AnimationPlayer.new()
	_add_rotation_animation(animation_player)
	prop.add_child(animation_player)
	
	return prop

# 创建道具模型
static func _create_prop_model(prop_type: int) -> Node3D:
	var model = Node3D.new()
	model.name = "Model"
	
	match prop_type:
		PropType.STAR:
			model.add_child(_create_star())
		PropType.GRENADE:
			model.add_child(_create_grenade())
		PropType.TANK:
			model.add_child(_create_tank())
		PropType.HELMET:
			model.add_child(_create_helmet())
		PropType.SHOVEL:
			model.add_child(_create_shovel())
		PropType.CLOCK:
			model.add_child(_create_clock())
	
	return model

# 创建星星道具
static func _create_star() -> CSGCombiner3D:
	var star = CSGCombiner3D.new()
	star.name = "Star"
	
	# 创建五角星
	for i in range(5):
		var arm = CSGBox3D.new()
		arm.size = Vector3(0.2, 0.1, 0.6)
		arm.rotation_degrees.y = i * 72
		
		# 设置材质
		var material = StandardMaterial3D.new()
		material.albedo_color = PROP_COLORS[PropType.STAR]
		material.emission_enabled = true
		material.emission = PROP_COLORS[PropType.STAR]
		material.emission_energy_multiplier = 0.5
		arm.material = material
		
		star.add_child(arm)
	
	# 添加中心圆
	var center = CSGCylinder3D.new()
	center.radius = 0.2
	center.height = 0.1
	center.rotation_degrees.x = 90
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = PROP_COLORS[PropType.STAR]
	material.emission_enabled = true
	material.emission = PROP_COLORS[PropType.STAR]
	material.emission_energy_multiplier = 0.5
	center.material = material
	
	star.add_child(center)
	
	return star

# 创建手雷道具
static func _create_grenade() -> CSGCombiner3D:
	var grenade = CSGCombiner3D.new()
	grenade.name = "Grenade"
	
	# 创建手雷主体
	var body = CSGSphere3D.new()
	body.radius = 0.3
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = PROP_COLORS[PropType.GRENADE]
	material.emission_enabled = true
	material.emission = PROP_COLORS[PropType.GRENADE]
	material.emission_energy_multiplier = 0.5
	body.material = material
	
	grenade.add_child(body)
	
	# 添加引信
	var fuse = CSGCylinder3D.new()
	fuse.radius = 0.05
	fuse.height = 0.2
	fuse.position.y = 0.3
	
	# 设置引信材质
	var fuse_material = StandardMaterial3D.new()
	fuse_material.albedo_color = Color(0.3, 0.3, 0.3)  # 灰色
	fuse.material = fuse_material
	
	grenade.add_child(fuse)
	
	return grenade

# 创建坦克道具
static func _create_tank() -> CSGCombiner3D:
	var tank = CSGCombiner3D.new()
	tank.name = "Tank"
	
	# 创建坦克底盘
	var chassis = CSGBox3D.new()
	chassis.size = Vector3(0.6, 0.1, 0.8)
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = PROP_COLORS[PropType.TANK]
	material.emission_enabled = true
	material.emission = PROP_COLORS[PropType.TANK]
	material.emission_energy_multiplier = 0.5
	chassis.material = material
	
	tank.add_child(chassis)
	
	# 添加炮塔
	var turret = CSGCylinder3D.new()
	turret.radius = 0.2
	turret.height = 0.1
	turret.position.y = 0.1
	turret.material = material
	
	tank.add_child(turret)
	
	# 添加炮管
	var barrel = CSGCylinder3D.new()
	barrel.radius = 0.05
	barrel.height = 0.4
	barrel.position = Vector3(0, 0.1, -0.3)
	barrel.rotation_degrees.x = 90
	barrel.material = material
	
	tank.add_child(barrel)
	
	return tank

# 创建头盔道具
static func _create_helmet() -> CSGCombiner3D:
	var helmet = CSGCombiner3D.new()
	helmet.name = "Helmet"
	
	# 创建头盔主体
	var body = CSGSphere3D.new()
	body.radius = 0.4
	body.material_override = StandardMaterial3D.new()
	body.material_override.albedo_color = PROP_COLORS[PropType.HELMET]
	body.material_override.emission_enabled = true
	body.material_override.emission = PROP_COLORS[PropType.HELMET]
	body.material_override.emission_energy_multiplier = 0.5
	
	# 切掉底部
	var cutter = CSGBox3D.new()
	cutter.size = Vector3(1.0, 0.5, 1.0)
	cutter.position.y = -0.3
	cutter.operation = CSGShape3D.OPERATION_SUBTRACTION
	
	body.add_child(cutter)
	helmet.add_child(body)
	
	return helmet

# 创建铲子道具
static func _create_shovel() -> CSGCombiner3D:
	var shovel = CSGCombiner3D.new()
	shovel.name = "Shovel"
	
	# 创建铲子手柄
	var handle = CSGCylinder3D.new()
	handle.radius = 0.05
	handle.height = 0.6
	handle.position.y = -0.1
	
	# 设置手柄材质
	var handle_material = StandardMaterial3D.new()
	handle_material.albedo_color = Color(0.6, 0.4, 0.2)  # 棕色
	handle.material = handle_material
	
	shovel.add_child(handle)
	
	# 创建铲头
	var head = CSGBox3D.new()
	head.size = Vector3(0.3, 0.05, 0.4)
	head.position = Vector3(0, 0.25, 0)
	
	# 设置铲头材质
	var head_material = StandardMaterial3D.new()
	head_material.albedo_color = PROP_COLORS[PropType.SHOVEL]
	head_material.emission_enabled = true
	head_material.emission = PROP_COLORS[PropType.SHOVEL]
	head_material.emission_energy_multiplier = 0.5
	head_material.metallic = 0.8
	head_material.roughness = 0.2
	head.material = head_material
	
	shovel.add_child(head)
	
	return shovel

# 创建时钟道具
static func _create_clock() -> CSGCombiner3D:
	var clock = CSGCombiner3D.new()
	clock.name = "Clock"
	
	# 创建时钟表盘
	var face = CSGCylinder3D.new()
	face.radius = 0.4
	face.height = 0.05
	face.rotation_degrees.x = 90
	
	# 设置表盘材质
	var face_material = StandardMaterial3D.new()
	face_material.albedo_color = PROP_COLORS[PropType.CLOCK]
	face_material.emission_enabled = true
	face_material.emission = PROP_COLORS[PropType.CLOCK]
	face_material.emission_energy_multiplier = 0.5
	face.material = face_material
	
	clock.add_child(face)
	
	# 添加时针
	var hour_hand = CSGBox3D.new()
	hour_hand.size = Vector3(0.05, 0.05, 0.2)
	hour_hand.position.z = 0.1
	
	# 设置时针材质
	var hand_material = StandardMaterial3D.new()
	hand_material.albedo_color = Color(0, 0, 0)  # 黑色
	hour_hand.material = hand_material
	
	clock.add_child(hour_hand)
	
	# 添加分针
	var minute_hand = CSGBox3D.new()
	minute_hand.size = Vector3(0.05, 0.05, 0.3)
	minute_hand.position.z = 0.15
	minute_hand.rotation_degrees.y = 90
	minute_hand.material = hand_material
	
	clock.add_child(minute_hand)
	
	return clock

# 设置道具属性
static func _setup_prop_properties(prop: Area3D, prop_type: int) -> void:
	# 添加自定义属性
	prop.set_meta("prop_type", prop_type)
	prop.set_meta("effect", PROP_EFFECTS[prop_type])
	
	# 添加信号连接
	# 这里将在后续实现道具效果

# 添加旋转动画
static func _add_rotation_animation(animation_player: AnimationPlayer) -> void:
	var animation = Animation.new()
	var track_index = animation.add_track(Animation.TYPE_VALUE)
	
	animation.track_set_path(track_index, "../Model:rotation_degrees")
	animation.track_insert_key(track_index, 0.0, Vector3(0, 0, 0))
	animation.track_insert_key(track_index, 2.0, Vector3(0, 360, 0))
	animation.loop_mode = Animation.LOOP_LINEAR
	
	animation_player.add_animation("rotate", animation)
	animation_player.play("rotate") 