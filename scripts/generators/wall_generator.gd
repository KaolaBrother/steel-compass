extends Node

class_name WallGenerator

# 墙体类型枚举
enum WallType {BRICK, STEEL, WATER, TREES, EAGLE}

# 墙体颜色
const WALL_COLORS = {
	WallType.BRICK: Color(0.7, 0.3, 0.2),  # 砖红色
	WallType.STEEL: Color(0.5, 0.5, 0.6),  # 钢灰色
	WallType.WATER: Color(0.2, 0.4, 0.8),  # 水蓝色
	WallType.TREES: Color(0.2, 0.5, 0.2),  # 树绿色
	WallType.EAGLE: Color(0.8, 0.7, 0.2)   # 金黄色
}

# 墙体属性
const WALL_PROPERTIES = {
	WallType.BRICK: {
		"destructible": true,
		"passable": false,
		"health": 2
	},
	WallType.STEEL: {
		"destructible": false,
		"passable": false,
		"health": 999
	},
	WallType.WATER: {
		"destructible": false,
		"passable": false,  # 坦克不能通过水
		"health": 999
	},
	WallType.TREES: {
		"destructible": true,
		"passable": true,   # 坦克可以通过树
		"health": 1
	},
	WallType.EAGLE: {
		"destructible": true,
		"passable": false,
		"health": 1
	}
}

# 生成墙体
static func generate_wall(wall_type: int, size: Vector3 = Vector3(1, 1.5, 1)) -> StaticBody3D:
	var wall = StaticBody3D.new()
	wall.name = "Wall"
	
	# 添加碰撞形状
	var collision_shape = CollisionShape3D.new()
	var box_shape = BoxShape3D.new()
	box_shape.size = size
	collision_shape.shape = box_shape
	wall.add_child(collision_shape)
	
	# 创建墙体视觉模型
	var wall_model = _create_wall_model(wall_type, size)
	wall.add_child(wall_model)
	
	# 设置墙体属性
	_setup_wall_properties(wall, wall_type)
	
	return wall

# 创建墙体模型
static func _create_wall_model(wall_type: int, size: Vector3) -> Node3D:
	var model = Node3D.new()
	model.name = "Model"
	
	match wall_type:
		WallType.BRICK:
			model.add_child(_create_brick_wall(size))
		WallType.STEEL:
			model.add_child(_create_steel_wall(size))
		WallType.WATER:
			model.add_child(_create_water(size))
		WallType.TREES:
			model.add_child(_create_trees(size))
		WallType.EAGLE:
			model.add_child(_create_eagle(size))
	
	return model

# 创建砖墙
static func _create_brick_wall(size: Vector3) -> CSGCombiner3D:
	var combiner = CSGCombiner3D.new()
	combiner.name = "BrickWall"
	
	# 创建基础墙体
	var base = CSGBox3D.new()
	base.name = "BrickBase"  # 添加名称以便识别
	base.size = size
	base.operation = CSGShape3D.OPERATION_UNION  # 显式设置为合并操作
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = WALL_COLORS[WallType.BRICK]
	base.material = material
	
	# 添加砖块纹理效果
	_add_brick_details(base, size)
	
	combiner.add_child(base)
	
	return combiner

# 添加砖块细节
static func _add_brick_details(base: CSGBox3D, size: Vector3) -> void:
	# 创建砖块间隙
	var brick_size = Vector3(0.2, 0.1, 0.1)
	var gap_size = 0.02
	
	# 水平间隙
	for y in range(int(size.y / (brick_size.y + gap_size))):
		var gap = CSGBox3D.new()
		gap.size = Vector3(size.x, gap_size, size.z)
		gap.position.y = -size.y/2 + (y + 0.5) * (brick_size.y + gap_size)
		gap.operation = CSGShape3D.OPERATION_SUBTRACTION
		
		base.add_child(gap)
	
	# 垂直间隙
	for x in range(int(size.x / (brick_size.x + gap_size))):
		var gap = CSGBox3D.new()
		gap.size = Vector3(gap_size, size.y, size.z)
		gap.position.x = -size.x/2 + (x + 0.5) * (brick_size.x + gap_size)
		gap.operation = CSGShape3D.OPERATION_SUBTRACTION
		
		base.add_child(gap)

# 创建钢墙
static func _create_steel_wall(size: Vector3) -> CSGCombiner3D:
	var combiner = CSGCombiner3D.new()
	combiner.name = "SteelWall"
	
	# 创建基础墙体
	var base = CSGBox3D.new()
	base.size = size
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = WALL_COLORS[WallType.STEEL]
	material.metallic = 0.8
	material.roughness = 0.2
	base.material = material
	
	# 添加钢板细节
	_add_steel_details(base, size)
	
	combiner.add_child(base)
	
	return combiner

# 添加钢板细节
static func _add_steel_details(base: CSGBox3D, size: Vector3) -> void:
	# 添加边缘凸起
	var edge_size = 0.05
	
	# 上边缘
	var top_edge = CSGBox3D.new()
	top_edge.size = Vector3(size.x, edge_size, size.z)
	top_edge.position.y = size.y/2 - edge_size/2
	
	# 设置材质
	var edge_material = StandardMaterial3D.new()
	edge_material.albedo_color = WALL_COLORS[WallType.STEEL].lightened(0.2)
	edge_material.metallic = 0.9
	edge_material.roughness = 0.1
	top_edge.material = edge_material
	
	base.add_child(top_edge)

# 创建水面
static func _create_water(size: Vector3) -> CSGCombiner3D:
	var combiner = CSGCombiner3D.new()
	combiner.name = "Water"
	
	# 创建水面
	var water = CSGBox3D.new()
	water.size = size
	
	# 设置材质
	var material = StandardMaterial3D.new()
	material.albedo_color = WALL_COLORS[WallType.WATER]
	material.metallic = 0.1
	material.roughness = 0.0
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.albedo_color.a = 0.7
	water.material = material
	
	combiner.add_child(water)
	
	return combiner

# 创建树丛
static func _create_trees(size: Vector3) -> CSGCombiner3D:
	var combiner = CSGCombiner3D.new()
	combiner.name = "Trees"
	
	# 创建地面
	var ground = CSGBox3D.new()
	ground.size = Vector3(size.x, 0.1, size.z)
	ground.position.y = -size.y/2 + 0.05
	
	# 设置地面材质
	var ground_material = StandardMaterial3D.new()
	ground_material.albedo_color = Color(0.3, 0.2, 0.1)  # 棕色
	ground.material = ground_material
	
	combiner.add_child(ground)
	
	# 添加多个树
	var tree_count = 5
	var rng = RandomNumberGenerator.new()
	rng.seed = int(size.x * 1000 + size.z * 100)
	
	for i in range(tree_count):
		var tree = _create_tree()
		tree.position = Vector3(
			rng.randf_range(-size.x/2 + 0.3, size.x/2 - 0.3),
			0,
			rng.randf_range(-size.z/2 + 0.3, size.z/2 - 0.3)
		)
		tree.scale = Vector3(
			rng.randf_range(0.8, 1.2),
			rng.randf_range(0.8, 1.2),
			rng.randf_range(0.8, 1.2)
		)
		combiner.add_child(tree)
	
	return combiner

# 创建单棵树
static func _create_tree() -> Node3D:
	var tree = Node3D.new()
	
	# 创建树干
	var trunk = CSGCylinder3D.new()
	trunk.radius = 0.1
	trunk.height = 0.5
	trunk.position.y = 0.25
	
	# 设置树干材质
	var trunk_material = StandardMaterial3D.new()
	trunk_material.albedo_color = Color(0.4, 0.3, 0.2)  # 棕色
	trunk.material = trunk_material
	
	# 创建树冠
	var crown = CSGSphere3D.new()
	crown.radius = 0.4
	crown.position.y = 0.6
	
	# 设置树冠材质
	var crown_material = StandardMaterial3D.new()
	crown_material.albedo_color = WALL_COLORS[WallType.TREES]
	crown.material = crown_material
	
	tree.add_child(trunk)
	tree.add_child(crown)
	
	return tree

# 创建老鹰基地
static func _create_eagle(size: Vector3) -> CSGCombiner3D:
	var combiner = CSGCombiner3D.new()
	combiner.name = "Eagle"
	
	# 创建基座
	var base = CSGBox3D.new()
	base.size = Vector3(size.x, size.y * 0.2, size.z)
	base.position.y = -size.y * 0.4
	
	# 设置基座材质
	var base_material = StandardMaterial3D.new()
	base_material.albedo_color = Color(0.3, 0.3, 0.3)  # 灰色
	base.material = base_material
	
	combiner.add_child(base)
	
	# 创建老鹰主体
	var eagle_body = CSGCylinder3D.new()
	eagle_body.radius = size.x * 0.3
	eagle_body.height = size.y * 0.6
	eagle_body.position.y = -size.y * 0.1
	
	# 设置老鹰材质
	var eagle_material = StandardMaterial3D.new()
	eagle_material.albedo_color = WALL_COLORS[WallType.EAGLE]
	eagle_body.material = eagle_material
	
	combiner.add_child(eagle_body)
	
	# 创建老鹰头部
	var eagle_head = CSGSphere3D.new()
	eagle_head.radius = size.x * 0.2
	eagle_head.position.y = size.y * 0.2
	
	# 设置头部材质
	var head_material = StandardMaterial3D.new()
	head_material.albedo_color = WALL_COLORS[WallType.EAGLE].darkened(0.2)
	eagle_head.material = head_material
	
	combiner.add_child(eagle_head)
	
	# 创建翅膀
	_add_eagle_wings(combiner, size)
	
	return combiner

# 添加老鹰翅膀
static func _add_eagle_wings(parent: CSGCombiner3D, size: Vector3) -> void:
	# 左翅膀
	var left_wing = CSGBox3D.new()
	left_wing.size = Vector3(size.x * 0.6, size.y * 0.1, size.z * 0.4)
	left_wing.position = Vector3(-size.x * 0.4, 0, 0)
	left_wing.rotation_degrees = Vector3(0, 0, 20)
	
	# 右翅膀
	var right_wing = CSGBox3D.new()
	right_wing.size = Vector3(size.x * 0.6, size.y * 0.1, size.z * 0.4)
	right_wing.position = Vector3(size.x * 0.4, 0, 0)
	right_wing.rotation_degrees = Vector3(0, 0, -20)
	
	# 设置翅膀材质
	var wing_material = StandardMaterial3D.new()
	wing_material.albedo_color = WALL_COLORS[WallType.EAGLE]
	left_wing.material = wing_material
	right_wing.material = wing_material
	
	parent.add_child(left_wing)
	parent.add_child(right_wing)

# 设置墙体属性
static func _setup_wall_properties(wall: StaticBody3D, wall_type: int) -> void:
	# 添加自定义属性
	wall.set_meta("wall_type", wall_type)
	wall.set_meta("destructible", WALL_PROPERTIES[wall_type]["destructible"])
	wall.set_meta("passable", WALL_PROPERTIES[wall_type]["passable"])
	wall.set_meta("health", WALL_PROPERTIES[wall_type]["health"])
	
	# 如果是可通过的墙体（如树），禁用碰撞
	if WALL_PROPERTIES[wall_type]["passable"]:
		for child in wall.get_children():
			if child is CollisionShape3D:
				child.disabled = true