extends Node

class_name TankGenerator

# 坦克类型枚举
enum TankType {PLAYER, BASIC, FAST, POWER, ARMOR, BOSS}

# 坦克颜色
const TANK_COLORS = {
	TankType.PLAYER: Color(0.0, 0.7, 0.0),  # 绿色
	TankType.BASIC: Color(0.7, 0.7, 0.7),   # 灰色
	TankType.FAST: Color(0.0, 0.7, 0.7),    # 青色
	TankType.POWER: Color(0.7, 0.0, 0.0),   # 红色
	TankType.ARMOR: Color(0.7, 0.7, 0.0),   # 黄色
	TankType.BOSS: Color(0.7, 0.0, 0.7)     # 紫色（初始颜色，会动态变化）
}

# 坦克属性
const TANK_PROPERTIES = {
	TankType.PLAYER: {
		"speed": 5.0,
		"health": 3,  # 从1点增加到3点
		"damage": 1,
		"fire_rate": 0.5
	},
	TankType.BASIC: {
		"speed": 3.0,
		"health": 1,
		"damage": 1,
		"fire_rate": 1.0
	},
	TankType.FAST: {
		"speed": 7.0,
		"health": 1,
		"damage": 1,
		"fire_rate": 0.8
	},
	TankType.POWER: {
		"speed": 4.0,
		"health": 2,  # 增加到2点生命值
		"damage": 2,
		"fire_rate": 1.2
	},
	TankType.ARMOR: {
		"speed": 2.5,
		"health": 3,  # 已经是3点生命值
		"damage": 1,
		"fire_rate": 1.5
	},
	TankType.BOSS: {
		"speed": 2.25,  # 默认速度的3/4（基础速度3.0 * 0.75）
		"health": 4,    # 需要击中4次才能摧毁
		"damage": 2,    # 伤害值2
		"fire_rate": 1.0
	}
}

# 生成坦克
static func generate_tank(tank_type: int) -> CharacterBody3D:
	# 创建坦克根节点
	var tank = CharacterBody3D.new()
	tank.name = "Tank"
	
	# 添加碰撞形状
	var collision_shape = CollisionShape3D.new()
	var box_shape = BoxShape3D.new()
	box_shape.size = Vector3(1.8, 1.5, 1.8)  # 增加高度
	collision_shape.shape = box_shape
	tank.add_child(collision_shape)
	
	# 创建坦克视觉模型
	var tank_model = _create_tank_model(tank_type)
	tank.add_child(tank_model)
	
	# 添加炮塔
	var turret = _create_turret(tank_type)
	tank_model.add_child(turret)
	
	# 设置坦克属性
	_setup_tank_properties(tank, tank_type)
	
	return tank

# 创建坦克模型
static func _create_tank_model(tank_type: int) -> Node3D:
	var model = Node3D.new()
	model.name = "Model"
	
	# 创建坦克底盘
	var chassis = CSGBox3D.new()
	chassis.name = "Chassis"
	chassis.size = Vector3(1.8, 0.8, 2.0)  # 增加高度
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = TANK_COLORS[tank_type]
	
	# BOSS坦克增加发光效果
	if tank_type == TankType.BOSS:
		material.emission_enabled = true
		material.emission = TANK_COLORS[tank_type].lightened(0.5)
		material.emission_energy_multiplier = 1.0
	
	chassis.material = material
	
	model.add_child(chassis)
	
	# 添加履带
	_add_tracks(model, tank_type)
	
	return model

# 添加履带
static func _add_tracks(model: Node3D, _tank_type: int) -> void:
	# 左履带
	var left_track = CSGBox3D.new()
	left_track.name = "LeftTrack"
	left_track.size = Vector3(0.4, 0.4, 2.2)
	left_track.position = Vector3(-0.8, -0.3, 0)  # 调整位置
	
	# 右履带
	var right_track = CSGBox3D.new()
	right_track.name = "RightTrack"
	right_track.size = Vector3(0.4, 0.4, 2.2)
	right_track.position = Vector3(0.8, -0.3, 0)  # 调整位置
	
	# 设置履带材质
	var track_material = StandardMaterial3D.new()
	track_material.albedo_color = Color(0.2, 0.2, 0.2)  # 深灰色
	left_track.material = track_material
	right_track.material = track_material
	
	model.add_child(left_track)
	model.add_child(right_track)

# 创建炮塔
static func _create_turret(tank_type: int) -> Node3D:
	var turret = Node3D.new()
	turret.name = "Turret"
	turret.position = Vector3(0, 0.6, 0)  # 增加高度
	
	# 创建炮塔基座
	var turret_base = CSGCylinder3D.new()
	turret_base.name = "TurretBase"
	turret_base.radius = 0.7
	turret_base.height = 0.5  # 增加高度
	
	# 创建炮管
	var barrel = CSGCylinder3D.new()
	barrel.name = "Barrel"
	barrel.radius = 0.2
	barrel.height = 1.5
	barrel.rotation_degrees = Vector3(90, 0, 0)
	barrel.position = Vector3(0, 0, -0.8)
	
	# 设置材质
	var turret_material = StandardMaterial3D.new()
	turret_material.albedo_color = TANK_COLORS[tank_type].darkened(0.2)
	
	# BOSS坦克炮塔也增加发光效果
	if tank_type == TankType.BOSS:
		turret_material.emission_enabled = true
		turret_material.emission = TANK_COLORS[tank_type].lightened(0.5)
		turret_material.emission_energy_multiplier = 1.0
	
	turret_base.material = turret_material
	barrel.material = turret_material
	
	# 添加射击点
	var shoot_point = Marker3D.new()
	shoot_point.name = "ShootPoint"
	shoot_point.position = Vector3(0, -1.6, 0)  # 调整坐标轴，因为炮管已旋转90度
	barrel.add_child(shoot_point)
	
	# 为BOSS坦克添加特殊的顶部发射点（用于发射追踪导弹）
	if tank_type == TankType.BOSS:
		var missile_launch_point = Marker3D.new()
		missile_launch_point.name = "MissileLaunchPoint"
		missile_launch_point.position = Vector3(0, 0.5, 0)  # 顶部发射点
		turret_base.add_child(missile_launch_point)
	
	turret.add_child(turret_base)
	turret.add_child(barrel)
	
	return turret

# 设置坦克属性
static func _setup_tank_properties(tank: CharacterBody3D, tank_type: int) -> void:
	# 添加自定义属性
	tank.set_meta("tank_type", tank_type)
	tank.set_meta("speed", TANK_PROPERTIES[tank_type]["speed"])
	tank.set_meta("health", TANK_PROPERTIES[tank_type]["health"])
	tank.set_meta("damage", TANK_PROPERTIES[tank_type]["damage"])
	tank.set_meta("fire_rate", TANK_PROPERTIES[tank_type]["fire_rate"])
	
	# 如果是玩家坦克，添加玩家控制脚本
	if tank_type == TankType.PLAYER:
		# 这里将在后续实现玩家控制脚本
		pass
	else:
		# 这里将在后续实现AI控制脚本
		pass 
